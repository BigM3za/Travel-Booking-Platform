// Owner: Member 3. /flights/[id]: flight details (FLT-17, GEN-06). Rendering: SSR (docs/frontend/rendering.md).
// Seats left change with every booking, so the page can't be cached; the data is public, so it is fetched without
// the visitor's cookies (publicFetch, uncached). Every time is shown in its airport's own zone, with the zone.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { LocalTime, Money } from '@/components/ui/format';
import { baggageText, cabinLabel, describeRefundTiers, formatMinutes } from '@/components/flights/flight-utils';
import { flightBookingHref, readFlightSearch } from '@/components/flights/search-params';
import type { FlightDetailsFull } from '@/components/flights/types';
import { publicFetch } from '@/lib/api/public-fetch';

const OBJECT_ID = /^[a-f\d]{24}$/i;

async function loadFlight(id: string): Promise<FlightDetailsFull> {
  if (!OBJECT_ID.test(id)) notFound(); // the backend would answer 400 for this
  return publicFetch<FlightDetailsFull>(`/flights/${encodeURIComponent(id)}`, { notFoundOn404: true });
}

export async function generateMetadata({ params }: PageProps<'/flights/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const flight = await loadFlight(id);
  const route = `${flight.departure.airport.code} to ${flight.arrival.airport.code}`;
  return {
    title: `${flight.flightNumber} · ${route}`,
    description: `${flight.airline.name} flight ${flight.flightNumber} from ${flight.departure.airport.name} to ${flight.arrival.airport.name}: local times, cabins, seats left, baggage and cancellation policy.`,
  };
}

function statusNote(flight: FlightDetailsFull): string | undefined {
  if (flight.bookable) return undefined;
  if (flight.status === 'CANCELLED') return 'This flight was cancelled by the airline, so it can no longer be booked.';
  if (flight.status === 'DEPARTED') return 'This flight has already departed, so it can no longer be booked.';
  return 'This flight can no longer be booked (the airline is deactivated or the departure has passed).';
}

export default async function FlightPage({ params, searchParams }: PageProps<'/flights/[id]'>) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const flight = await loadFlight(id);
  const party = readFlightSearch(query); // the passenger counts a search link carried here
  const note = statusNote(flight);

  return (
    <PageContainer>
      <PageHeader
        title={`${flight.flightNumber} · ${flight.departure.airport.code} to ${flight.arrival.airport.code}`}
        description={`${flight.airline.name} · ${formatMinutes(flight.durationMinutes)} · direct`}
        actions={<ButtonLink href="/flights" variant="secondary">Search flights</ButtonLink>}
      />

      {note && (
        <Alert tone="warning" className="mb-4">
          {note}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-3">
              {flight.airline.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- /uploads are same-origin (conventions.md, section 11)
                <img src={flight.airline.logoUrl} alt="" loading="lazy" className="h-12 w-12 rounded object-contain" />
              ) : null}
              <div>
                <CardTitle>{flight.airline.name}</CardTitle>
                <p className="text-sm text-muted">Flight {flight.flightNumber}</p>
              </div>
              {flight.status !== 'SCHEDULED' && (
                <Badge tone="danger" className="ml-auto">
                  {flight.status === 'CANCELLED' ? 'Cancelled' : 'Departed'}
                </Badge>
              )}
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted">
                  Departs · {flight.departure.airport.code} {flight.departure.airport.name}
                </p>
                <LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} />
                <p className="text-xs text-subtle">{flight.departure.airport.timezone}</p>
              </div>
              <div>
                <p className="text-xs text-muted">
                  Arrives · {flight.arrival.airport.code} {flight.arrival.airport.name}
                </p>
                <LocalTime value={flight.arrival.at} timeZone={flight.arrival.airport.timezone} />
                <p className="text-xs text-subtle">{flight.arrival.airport.timezone}</p>
              </div>
            </div>
          </Card>

          <Card>
            <CardTitle>Cabins</CardTitle>
            {flight.cabins.length === 0 ? (
              <p className="mt-3 text-sm text-muted">The airline has not added any cabin to this flight yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border" aria-label="Cabins">
                {flight.cabins.map((cabin) => (
                  <li key={cabin.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <p className="font-medium">{cabinLabel(cabin.cabinClass)}</p>
                      <p className="text-xs text-muted">{baggageText(cabin.baggage)}</p>
                      <p className={cabin.seatsRemaining <= 5 ? 'text-xs text-warning' : 'text-xs text-muted'}>
                        {cabin.seatsRemaining === 0
                          ? 'Sold out'
                          : `${cabin.seatsRemaining} of ${cabin.seatsTotal} seats left`}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:justify-end">
                      <div className="sm:text-right">
                        <p className="font-semibold">
                          <Money amount={cabin.price} currency={PLATFORM_CURRENCY} />
                        </p>
                        <p className="text-xs text-muted">per adult or child</p>
                      </div>
                      {flight.bookable && cabin.seatsRemaining > 0 && (
                        <ButtonLink
                          href={flightBookingHref(flight.id, party, { cabinClass: cabin.cabinClass })}
                          aria-label={`Book ${cabinLabel(cabin.cabinClass)} on ${flight.flightNumber}`}
                        >
                          Book
                        </ButtonLink>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Infants (under 2) pay 10% of the fare and don&apos;t take a seat.</p>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardTitle>Baggage</CardTitle>
            {flight.extraBagPolicy ? (
              <p className="mt-2 text-sm">
                Extra bags cost <Money amount={flight.extraBagPolicy.extraBagPrice} currency={PLATFORM_CURRENCY} /> each, up to{' '}
                {flight.extraBagPolicy.maxExtraBags} per passenger.
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted">This airline has not set a price for extra bags.</p>
            )}
          </Card>
          <Card>
            <CardTitle>Cancellation policy</CardTitle>
            <ul className="mt-2 space-y-1 text-sm">
              {describeRefundTiers(flight.cancellationPolicy.tiers).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </PageContainer>
  );
}
