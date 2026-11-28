import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { LocalTime, Money } from '@/components/ui/format';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { serverFetch } from '@/lib/api/server-fetch';
import { ApiError } from '@/lib/api/errors';
import { requireUser } from '@/lib/auth/current-user';
import { FlightBookingHoldForm, type FlightDetails, type HoldBookingSummary } from '@/components/flight-bookings/flight-booking-hold-form';

export const metadata: Metadata = { title: 'Book a flight' };

export default async function FlightBookingPage({
  params,
  searchParams,
}: PageProps<'/flights/[id]/book'>) {
  const user = await requireUser();
  if (user.role !== 'USER') redirect('/forbidden');

  const [{ id }, query] = await Promise.all([params, searchParams]);
  const outboundResult = readFlightId(id, 'Outbound flight');
  if ('error' in outboundResult) return <BookingError message={outboundResult.error} />;

  const returnFlightId = first(query.returnFlightId);
  const returnCabinId = first(query.returnCabinId);
  if (Boolean(returnFlightId) !== Boolean(returnCabinId)) {
    return <BookingError message="A round trip needs both a return flight and its cabin. Go back to flight search and select the return option again." />;
  }

  const bookingId = first(query.bookingId);
  const [outboundResultData, returnResultData, bookingResult] = await Promise.all([
    readFlight(outboundResult.id),
    returnFlightId ? readFlight(returnFlightId) : Promise.resolve(null),
    bookingId ? readBooking(bookingId) : Promise.resolve(null),
  ]);
  if ('error' in outboundResultData) return <BookingError message={outboundResultData.error} />;
  if (returnResultData && 'error' in returnResultData) {
    return <BookingError message={`The selected return flight could not be loaded: ${returnResultData.error}`} />;
  }
  if (bookingResult && 'error' in bookingResult) return <BookingError message={bookingResult.error} />;

  const outbound = outboundResultData.flight;
  const requestedCabinClass = first(query.cabinClass);
  const outboundCabin = chooseCabin(outbound, requestedCabinClass);
  if (!outboundCabin) return <BookingError message="The selected cabin is not available on this flight. Return to search and choose another cabin." />;

  const returnFlight = returnResultData?.flight;
  const returnCabin = returnFlight ? returnFlight.cabins.find((cabin) => cabin._id === returnCabinId) : undefined;
  if (returnFlight && !returnCabin) {
    return <BookingError message="The selected return cabin does not belong to that return flight. Return to search and choose the return option again." />;
  }

  if (bookingResult && 'booking' in bookingResult) {
    const booking = bookingResult.booking;
    if (!booking.segments.some((segment) => segment.flightId === outbound._id)) {
      return <BookingError message="This booking does not match the outbound flight in the address. Open the booking from your booking page." />;
    }
  }

  const adults = positiveInteger(first(query.adults), 1);
  const children = nonNegativeInteger(first(query.children), 0);
  const infants = nonNegativeInteger(first(query.infants), 0);
  const cabinOptions = outbound.cabins.map((cabin) => ({ id: cabin._id, cabinClass: cabin.cabinClass, price: cabin.price, seatsRemaining: cabin.seatsRemaining }));
  const returnCabinOptions = returnFlight?.cabins.map((cabin) => ({ id: cabin._id, cabinClass: cabin.cabinClass, price: cabin.price, seatsRemaining: cabin.seatsRemaining })) ?? [];
  const total = outboundCabin.price + (returnCabin?.price ?? 0);
  const initialBooking = bookingResult && 'booking' in bookingResult ? bookingResult.booking : null;
  const initialBookingError = bookingResult && 'loadError' in bookingResult ? bookingResult.loadError : null;

  return (
    <PageContainer>
      <PageHeader title="Book your flight" description="Check your flights, choose your cabin and hold seats while you complete the booking." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
        <div className="space-y-4">
          <FlightCard flight={outbound} selectedCabin={outboundCabin} leg="Outbound" />
          {returnFlight && returnCabin && <FlightCard flight={returnFlight} selectedCabin={returnCabin} leg="Return" />}
          <Card>
            <CardTitle>Fare estimate</CardTitle>
            <p className="mt-3 text-sm text-muted">Per traveller, before passenger details and optional bags.</p>
            <p className="mt-2 text-xl font-semibold"><Money amount={total} currency="USD" /></p>
            {returnFlight && <p className="mt-1 text-sm text-muted">Outbound and return fares combined.</p>}
          </Card>
        </div>
        <FlightBookingHoldForm
          outbound={outbound}
          outboundCabins={cabinOptions}
          initialOutboundCabinId={outboundCabin._id}
          returnFlight={returnFlight}
          returnCabins={returnCabinOptions}
          initialReturnCabinId={returnCabin?._id}
          initialCounts={{ adults, children, infants }}
          initialBooking={initialBooking}
          initialBookingError={initialBookingError}
        />
      </div>
    </PageContainer>
  );
}

function FlightCard({ flight, selectedCabin, leg }: { flight: FlightDetails; selectedCabin: FlightDetails['cabins'][number]; leg: string }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{leg} · {flight.flightNumber}</p>
          <CardTitle className="mt-1">{flight.departure.airport.cityId} to {flight.arrival.airport.cityId}</CardTitle>
        </div>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-sm font-medium">{selectedCabin.cabinClass.replaceAll('_', ' ')}</span>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted">Departs · {flight.departure.airport.name}</p>
          <LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} />
        </div>
        <div>
          <p className="text-xs text-muted">Arrives · {flight.arrival.airport.name}</p>
          <LocalTime value={flight.arrival.at} timeZone={flight.arrival.airport.timezone} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-sm">
        <span>{selectedCabin.seatsRemaining} seats left in this cabin</span>
        <span>Fare <Money amount={selectedCabin.price} currency="USD" /></span>
      </div>
    </Card>
  );
}

function BookingError({ message }: { message: string }) {
  return (
    <PageContainer>
      <PageHeader title="Flight booking unavailable" />
      <Alert tone="danger" title="Check your flight selection">{message}</Alert>
      <ButtonLink href="/flights" variant="secondary" className="mt-5">Back to flight search</ButtonLink>
    </PageContainer>
  );
}

async function readFlight(id: string): Promise<{ flight: FlightDetails } | { error: string }> {
  try {
    return { flight: await serverFetch<FlightDetails>(`/flights/${encodeURIComponent(id)}`) };
  } catch (error) {
    return { error: apiMessage(error) };
  }
}

async function readBooking(id: string): Promise<{ booking: HoldBookingSummary } | { error: string } | { loadError: string }> {
  try {
    return { booking: await serverFetch<HoldBookingSummary>(`/flight-bookings/${encodeURIComponent(id)}`) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return { error: 'That booking could not be found for your account.' };
    return { loadError: apiMessage(error) };
  }
}

function apiMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'We could not load this flight. Check your connection and try again.';
}

function readFlightId(id: string, label: string): { id: string } | { error: string } {
  if (/^[a-f\d]{24}$/i.test(id)) return { id };
  return { error: `${label} ID is invalid. Return to search and choose the flight again.` };
}

function chooseCabin(flight: FlightDetails, cabinClass: string | undefined) {
  return cabinClass ? flight.cabins.find((cabin) => cabin.cabinClass === cabinClass) : flight.cabins[0];
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function nonNegativeInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}
