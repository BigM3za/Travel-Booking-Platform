// Owner: Member 3. FLT-11, FLT-12, FLT-15: the flight search results, one page at a time (GEN-05). Server-compatible,
// so /flights renders it on the server. Times are shown in each airport's own zone (GEN-06). Embeddable (ITN-26,
// Member 7):
//
//   <FlightResults data={response} pathname={`/itineraries/${id}/edit`} searchParams={params} state={state} />
//
// One way: every cabin has a "Book" link to Member 4's /flights/[id]/book.
// Round trip, step 1: the outbound list; "Select" adds ?outboundId=&outboundCabin= to the URL.
// Round trip, step 2 (selectedOutbound given): the picked outbound flight on top and the return list below;
// "Book round trip" opens Member 4's booking page with both flights.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LocalTime, Money } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import type { SearchParams } from '@/lib/api/pagination';
import { baggageText, cabinLabel, formatMinutes } from './flight-utils';
import {
  clearOutboundHref,
  flightBookingHref,
  flightPageHref,
  selectOutboundHref,
  type FlightSearchState,
} from './search-params';
import type { FlightSearchPage, FlightSearchResponse, FlightSearchResult, SelectedOutbound } from './types';

type Mode = 'oneWay' | 'pickOutbound' | 'pickReturn';

export function FlightResults({
  data,
  pathname,
  searchParams,
  state,
  selectedOutbound,
  keep,
  emptyAction,
}: {
  data: FlightSearchResponse;
  /** The page the results are on, for the page links. */
  pathname: string;
  searchParams: SearchParams | URLSearchParams;
  /** The search in the URL (readFlightSearch), for the passenger counts and the links. */
  state: FlightSearchState;
  /** Round trip step 2: the outbound flight the traveller already picked. */
  selectedOutbound?: SelectedOutbound;
  /** Extra URL parameters to keep in the links, e.g. Member 7's { group: '2' }. */
  keep?: Record<string, string>;
  /** Shown under the empty state, e.g. a link that clears the filters. */
  emptyAction?: ReactNode;
}) {
  const roundTrip = data.tripType === 'ROUND_TRIP';

  if (roundTrip && selectedOutbound) {
    return (
      <div className="space-y-6">
        <SelectedOutboundCard flight={selectedOutbound} changeHref={clearOutboundHref(pathname, state, keep)} />
        <ResultList
          title="Choose your return flight"
          page={data.return}
          mode="pickReturn"
          pathname={pathname}
          searchParams={searchParams}
          state={state}
          selectedOutbound={selectedOutbound}
          keep={keep}
          emptyAction={
            emptyAction ?? (
              <ButtonLink href={clearOutboundHref(pathname, state, keep)} variant="secondary">
                Change the outbound flight
              </ButtonLink>
            )
          }
        />
      </div>
    );
  }

  return (
    <ResultList
      title={roundTrip ? 'Choose your outbound flight' : undefined}
      page={data.outbound}
      mode={roundTrip ? 'pickOutbound' : 'oneWay'}
      pathname={pathname}
      searchParams={searchParams}
      state={state}
      keep={keep}
      emptyAction={emptyAction}
    />
  );
}

function ResultList({
  title,
  page,
  mode,
  pathname,
  searchParams,
  state,
  selectedOutbound,
  keep,
  emptyAction,
}: {
  title?: string;
  page: FlightSearchPage | undefined;
  mode: Mode;
  pathname: string;
  searchParams: SearchParams | URLSearchParams;
  state: FlightSearchState;
  selectedOutbound?: SelectedOutbound;
  keep?: Record<string, string>;
  emptyAction?: ReactNode;
}) {
  if (!page || page.total === 0) {
    return (
      <EmptyState
        title="No flights found"
        description="No flight on that date has enough free seats for your party. Try another date, fewer passengers, another cabin, or remove a filter."
        action={emptyAction}
      />
    );
  }

  const first = (page.page - 1) * page.limit + 1;
  const last = first + page.items.length - 1;

  return (
    <section aria-label={title ?? 'Flights'}>
      {title && <h2 className="mb-1 text-lg font-semibold">{title}</h2>}
      <p className="mb-3 text-sm text-muted" aria-live="polite">
        {page.total} {page.total === 1 ? 'flight' : 'flights'} found
        {page.totalPages > 1 && ` · showing ${first}-${last}`}
      </p>
      <ul className="space-y-4">
        {page.items.map((flight) => (
          <li key={flight.id}>
            <FlightCard
              flight={flight}
              mode={mode}
              pathname={pathname}
              state={state}
              selectedOutbound={selectedOutbound}
              keep={keep}
            />
          </li>
        ))}
      </ul>
      <Pagination page={page.page} totalPages={page.totalPages} pathname={pathname} searchParams={searchParams} label="Result pages" />
    </section>
  );
}

function FlightCard({
  flight,
  mode,
  pathname,
  state,
  selectedOutbound,
  keep,
}: {
  flight: FlightSearchResult;
  mode: Mode;
  pathname: string;
  state: FlightSearchState;
  selectedOutbound?: SelectedOutbound;
  keep?: Record<string, string>;
}) {
  const party = { adults: state.adults, children: state.children, infants: state.infants };
  const actionLabel = mode === 'oneWay' ? 'Book' : mode === 'pickOutbound' ? 'Select' : 'Book round trip';

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {flight.airline.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- /uploads are same-origin (conventions.md, section 11)
            <img src={flight.airline.logoUrl} alt="" loading="lazy" className="h-10 w-10 rounded object-contain" />
          ) : null}
          <div className="min-w-0">
            <p className="font-semibold leading-snug">
              <Link href={flightPageHref(flight.id, party)} className="hover:underline">
                {flight.airline.name} · {flight.flightNumber}
              </Link>
            </p>
            <p className="text-sm text-muted">{formatMinutes(flight.durationMinutes)} · direct</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">from, for your party</p>
          <p className="text-xl font-semibold">
            <Money amount={flight.fromPrice} currency={flight.currency} />
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted">
            Departs · {flight.departure.airport.code} {flight.departure.airport.name}
          </p>
          <LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} />
        </div>
        <div>
          <p className="text-xs text-muted">
            Arrives · {flight.arrival.airport.code} {flight.arrival.airport.name}
          </p>
          <LocalTime value={flight.arrival.at} timeZone={flight.arrival.airport.timezone} />
        </div>
      </div>

      <ul className="mt-4 divide-y divide-border border-t border-border" aria-label="Cabins">
        {flight.cabins.map((cabin) => {
          const href =
            mode === 'oneWay'
              ? flightBookingHref(flight.id, party, { cabinClass: cabin.cabinClass })
              : mode === 'pickOutbound'
                ? selectOutboundHref(pathname, state, flight.id, cabin.cabinClass, keep)
                : flightBookingHref(selectedOutbound!.id, party, {
                    cabinClass: selectedOutbound!.cabinClass,
                    returnFlightId: flight.id,
                    returnCabinId: cabin.id,
                  });
          return (
            <li key={cabin.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <p className="font-medium">{cabinLabel(cabin.cabinClass)}</p>
                <p className="text-xs text-muted">{baggageText(cabin.baggage)}</p>
                {cabin.seatsRemaining <= 5 && <Badge tone="warning">Only {cabin.seatsRemaining} left</Badge>}
              </div>
              <div className="flex items-center justify-between gap-4 sm:justify-end">
                <div className="sm:text-right">
                  <p className="font-semibold">
                    <Money amount={cabin.totalPrice} currency={flight.currency} />
                  </p>
                  <p className="text-xs text-muted">
                    <Money amount={cabin.pricePerSeat} currency={flight.currency} /> per seat
                  </p>
                </div>
                <ButtonLink href={href} aria-label={`${actionLabel}: ${flight.flightNumber}, ${cabinLabel(cabin.cabinClass)}`}>
                  {actionLabel}
                </ButtonLink>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function SelectedOutboundCard({ flight, changeHref }: { flight: SelectedOutbound; changeHref: string }) {
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Your outbound flight</p>
          <p className="font-semibold">
            {flight.airlineName} · {flight.flightNumber} · {flight.departure.airport.code} to {flight.arrival.airport.code}
          </p>
        </div>
        <Badge>{cabinLabel(flight.cabinClass)}</Badge>
      </div>
      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} />
        <LocalTime value={flight.arrival.at} timeZone={flight.arrival.airport.timezone} />
      </div>
      <p className="mt-3 text-sm text-muted">
        <Money amount={flight.pricePerSeat} currency={PLATFORM_CURRENCY} /> per seat ·{' '}
        <Link href={changeHref} className="underline">
          Change outbound flight
        </Link>
      </p>
    </Card>
  );
}
