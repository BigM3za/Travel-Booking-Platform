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
import { FlightBookingHoldForm, type FlightDetails } from '@/components/flight-bookings/flight-booking-hold-form';
import { FlightPassengerForm } from '@/components/flight-bookings/flight-passenger-form';
import { FlightBookingSummary } from '@/components/flight-bookings/flight-booking-summary';
import {
  bookingDetailsHref,
  getBookingStep,
  type BookingDetail,
  type BookingLeg,
  type BookingSegmentDetail,
} from '@/components/flight-bookings/booking-utils';

export const metadata: Metadata = { title: 'Book a flight' };

type Cabin = FlightDetails['cabins'][number];

export default async function FlightBookingPage({
  params,
  searchParams,
}: PageProps<'/flights/[id]/book'>) {
  const user = await requireUser();
  if (user.role !== 'USER') redirect('/forbidden');

  const [{ id }, query] = await Promise.all([params, searchParams]);
  const outboundResult = readFlightId(id, 'Outbound flight');
  if ('error' in outboundResult) return <BookingError message={outboundResult.error} />;

  const bookingId = first(query.bookingId);
  const queryReturnFlightId = first(query.returnFlightId);
  const queryReturnCabinId = first(query.returnCabinId);
  if (!bookingId && Boolean(queryReturnFlightId) !== Boolean(queryReturnCabinId)) {
    return <BookingError message="A round trip needs both a return flight and its cabin. Go back to flight search and select the return option again." />;
  }

  const [outboundResultData, bookingResult] = await Promise.all([
    readFlight(outboundResult.id),
    bookingId ? readBooking(bookingId) : Promise.resolve(null),
  ]);
  if ('error' in outboundResultData) return <BookingError message={outboundResultData.error} />;
  if (bookingResult && 'error' in bookingResult) return <BookingError message={bookingResult.error} />;
  const outbound = outboundResultData.flight;

  const booking = bookingResult && 'booking' in bookingResult ? bookingResult.booking : null;
  const initialBookingError = bookingResult && 'loadError' in bookingResult ? bookingResult.loadError : null;
  if (booking) {
    // A saved booking drives the page: ?bookingId= alone is enough to resume, round trips included.
    const outboundSegment = segmentFor(booking, 'OUTBOUND');
    if (!outboundSegment || outboundSegment.flightId !== outbound._id) {
      return <BookingError message="This booking does not match the outbound flight in the address. Open the booking from your booking page." />;
    }
    return <BookingStepPage booking={booking} outbound={outbound} outboundSegment={outboundSegment} />;
  }

  // No booking yet: choose cabins and hold seats (PR 1).
  const returnResultData = queryReturnFlightId ? await readFlight(queryReturnFlightId) : null;
  if (returnResultData && 'error' in returnResultData) {
    return <BookingError message={`The selected return flight could not be loaded: ${returnResultData.error}`} />;
  }

  const outboundCabin = chooseCabin(outbound, first(query.cabinClass));
  if (!outboundCabin) return <BookingError message="The selected cabin is not available on this flight. Return to search and choose another cabin." />;

  const returnFlight = returnResultData?.flight;
  const returnCabin = returnFlight ? returnFlight.cabins.find((cabin) => cabin._id === queryReturnCabinId) : undefined;
  if (returnFlight && !returnCabin) {
    return <BookingError message="The selected return cabin does not belong to that return flight. Return to search and choose the return option again." />;
  }

  const adults = positiveInteger(first(query.adults), 1);
  const children = nonNegativeInteger(first(query.children), 0);
  const infants = nonNegativeInteger(first(query.infants), 0);
  const cabinOptions = outbound.cabins.map(toCabinChoice);
  const returnCabinOptions = returnFlight?.cabins.map(toCabinChoice) ?? [];
  const total = outboundCabin.price + (returnCabin?.price ?? 0);

  return (
    <PageContainer>
      <PageHeader title="Book your flight" description="Check your flights, choose your cabin and hold seats while you complete the booking." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
        <div className="space-y-4">
          <FlightCard flight={outbound} cabinClass={outboundCabin.cabinClass} cabin={outboundCabin} leg="Outbound" />
          {returnFlight && returnCabin && <FlightCard flight={returnFlight} cabinClass={returnCabin.cabinClass} cabin={returnCabin} leg="Return" />}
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
          initialBookingError={initialBookingError}
        />
      </div>
    </PageContainer>
  );
}

/** Passengers, summary, or a closed state, for a booking that already exists (FLT-19, FLT-21). */
async function BookingStepPage({
  booking,
  outbound,
  outboundSegment,
}: {
  booking: BookingDetail;
  outbound: FlightDetails;
  outboundSegment: BookingSegmentDetail;
}) {
  const returnSegment = segmentFor(booking, 'RETURN');
  // The return flight only adds baggage hints and time zones; the page still works if it cannot be loaded.
  const returnResult = returnSegment ? await readFlight(returnSegment.flightId) : null;
  const returnFlight = returnResult && 'flight' in returnResult ? returnResult.flight : undefined;

  const outboundCabin = outbound.cabins.find((cabin) => cabin.cabinClass === outboundSegment.cabinClass);
  const returnCabin = returnSegment ? returnFlight?.cabins.find((cabin) => cabin.cabinClass === returnSegment.cabinClass) : undefined;
  const legs: BookingLeg[] = [
    toLeg(outboundSegment, outbound, outboundCabin),
    ...(returnSegment ? [toLeg(returnSegment, returnFlight, returnCabin)] : []),
  ];

  const step = getBookingStep(booking);
  const header = {
    passengers: { title: 'Passenger details', description: 'Your seats are held. Add each traveller before the hold expires.' },
    summary: { title: 'Review your booking', description: 'Check your flights, travellers and price, then continue to payment.' },
  } as const;
  const { title, description } = step === 'passengers' || step === 'summary' ? header[step] : { title: 'Your flight booking', description: undefined };

  return (
    <PageContainer>
      <PageHeader title={title} description={description} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)]">
        <div className="space-y-4">
          <FlightCard flight={outbound} cabinClass={outboundSegment.cabinClass} leg="Outbound" />
          {returnSegment && returnFlight && <FlightCard flight={returnFlight} cabinClass={returnSegment.cabinClass} leg="Return" />}
          {returnSegment && !returnFlight && (
            <Alert tone="info">Return flight {returnSegment.flightNumber} details could not be loaded. Its baggage allowance is checked when you save.</Alert>
          )}
        </div>
        <div>
          {step === 'passengers' && <FlightPassengerForm booking={booking} legs={legs} />}
          {step === 'summary' && <FlightBookingSummary booking={booking} legs={legs} />}
          {step === 'expired' && (
            <Card>
              <CardTitle>Hold expired</CardTitle>
              <Alert tone="warning" className="mt-3">The seat hold time has ended. These seats are no longer reserved for you.</Alert>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <ButtonLink href={holdAgainHref(booking, outbound._id, returnFlight, returnCabin)}>Hold seats again</ButtonLink>
                <ButtonLink href="/flights" variant="secondary">Search flights</ButtonLink>
              </div>
            </Card>
          )}
          {step === 'confirmed' && (
            <Card>
              <CardTitle>Booking already confirmed</CardTitle>
              <p className="mt-2 text-sm text-muted">This booking is {booking.status.toLowerCase()} and has been paid. There is nothing more to do here.</p>
              <ButtonLink href={bookingDetailsHref(booking.id)} className="mt-4">View booking</ButtonLink>
            </Card>
          )}
          {(step === 'closed' || step === 'hold') && (
            <Card>
              <CardTitle>Booking is no longer active</CardTitle>
              <Alert tone="warning" className="mt-3">This booking has status {booking.status.replaceAll('_', ' ').toLowerCase()}, so it cannot be changed or paid.</Alert>
              <ButtonLink href={bookingDetailsHref(booking.id)} variant="secondary" className="mt-4">View booking</ButtonLink>
            </Card>
          )}
        </div>
      </div>
    </PageContainer>
  );
}

function FlightCard({ flight, cabinClass, cabin, leg }: { flight: FlightDetails; cabinClass: string; cabin?: Cabin; leg: string }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{leg} · {flight.flightNumber}</p>
          <CardTitle className="mt-1">{flight.departure.airport.cityId} to {flight.arrival.airport.cityId}</CardTitle>
        </div>
        <span className="rounded-full bg-primary-soft px-3 py-1 text-sm font-medium">{cabinClass.replaceAll('_', ' ')}</span>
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
      {cabin && (
        <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-sm">
          <span>{cabin.seatsRemaining} seats left in this cabin</span>
          <span>Fare <Money amount={cabin.price} currency="USD" /></span>
        </div>
      )}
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

function segmentFor(booking: BookingDetail, direction: BookingSegmentDetail['direction']): BookingSegmentDetail | undefined {
  return booking.segments.find((segment) => segment.direction === direction);
}

function toLeg(segment: BookingSegmentDetail, flight: FlightDetails | undefined, cabin: Cabin | undefined): BookingLeg {
  return {
    direction: segment.direction,
    flightNumber: segment.flightNumber,
    baggage: cabin?.baggage ?? null,
    departureTimeZone: flight?.departure.airport.timezone ?? null,
    arrivalTimeZone: flight?.arrival.airport.timezone ?? null,
  };
}

function toCabinChoice(cabin: Cabin) {
  return { id: cabin._id, cabinClass: cabin.cabinClass, price: cabin.price, seatsRemaining: cabin.seatsRemaining };
}

/** Back to the hold step with the same flights, cabins and traveller counts (flight search if unknown). */
function holdAgainHref(booking: BookingDetail, outboundId: string, returnFlight: FlightDetails | undefined, returnCabin: Cabin | undefined): string {
  const search = new URLSearchParams({
    cabinClass: segmentFor(booking, 'OUTBOUND')?.cabinClass ?? '',
    adults: String(booking.passengerCounts.adults),
    children: String(booking.passengerCounts.children),
    infants: String(booking.passengerCounts.infants),
  });
  if (segmentFor(booking, 'RETURN')) {
    if (!returnFlight || !returnCabin) return '/flights';
    search.set('returnFlightId', returnFlight._id);
    search.set('returnCabinId', returnCabin._id);
  }
  return `/flights/${encodeURIComponent(outboundId)}/book?${search.toString()}`;
}

async function readFlight(id: string): Promise<{ flight: FlightDetails } | { error: string }> {
  try {
    return { flight: await serverFetch<FlightDetails>(`/flights/${encodeURIComponent(id)}`) };
  } catch (error) {
    return { error: apiMessage(error) };
  }
}

async function readBooking(id: string): Promise<{ booking: BookingDetail } | { error: string } | { loadError: string }> {
  if (!/^[a-f\d]{24}$/i.test(id)) return { error: 'That booking ID is invalid. Open the booking from your booking page.' };
  try {
    return { booking: await serverFetch<BookingDetail>(`/flight-bookings/${encodeURIComponent(id)}`) };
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
