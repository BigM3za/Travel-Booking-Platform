// Owner: Member 3. /flights: flight search (FLT-11, FLT-12, FLT-15). Rendering: SSR (docs/frontend/rendering.md).
// The search lives in the URL, so every search is a server render of a shareable link: results are always fresh
// (seats change with every booking, so they can't be cached), they work without JavaScript, and search engines see
// real content. The data is public, so it is fetched without the visitor's cookies (publicFetch, uncached); only the
// search card runs in the browser.
import type { Metadata } from 'next';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { FlightResults } from '@/components/flights/flight-results';
import { FlightSearchForm } from '@/components/flights/flight-search-form';
import { partyText } from '@/components/flights/flight-utils';
import {
  flightResultsHref,
  flightSearchQuery,
  hasRoute,
  isRoundTrip,
  readFlightSearch,
} from '@/components/flights/search-params';
import type { FlightDetailsFull, FlightSearchResponse, SelectedOutbound } from '@/components/flights/types';
import { errorMessage, isApiError, type ApiError } from '@/lib/api/errors';
import { publicFetch } from '@/lib/api/public-fetch';

export async function generateMetadata({ searchParams }: PageProps<'/flights'>): Promise<Metadata> {
  const state = readFlightSearch(await searchParams);
  const route = state.from && state.to;
  return {
    title: route ? `Flights from ${state.from} to ${state.to}` : 'Flights',
    description: route
      ? `Compare flights from ${state.from} to ${state.to}: prices for your whole party, cabins, baggage and local departure and arrival times, then book securely.`
      : 'Search flights one way or round trip: compare prices for your whole party, cabins, baggage and local times, then book securely.',
  };
}

/** The backend's reason: its field messages when it names fields (the form also shows them in place), else its message. */
function searchErrorText(error: ApiError): string {
  const messages = Object.values(error.fieldErrors).flat();
  return messages.length > 0 ? messages.join(' ') : errorMessage(error);
}

/** Round trip step 2: the flight and cabin picked in step 1, read again from the backend (the URL is not trusted). */
async function loadSelectedOutbound(id: string, cabinClass: string, from: string | undefined): Promise<SelectedOutbound | undefined> {
  try {
    const flight = await publicFetch<FlightDetailsFull>(`/flights/${id}`);
    const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass);
    if (!cabin || (from && flight.departure.airport.code !== from)) return undefined;
    return {
      id: flight.id,
      flightNumber: flight.flightNumber,
      airlineName: flight.airline.name,
      departure: flight.departure,
      arrival: flight.arrival,
      cabinClass: cabin.cabinClass,
      pricePerSeat: cabin.price,
    };
  } catch {
    return undefined; // an unknown flight: show the outbound list again
  }
}

export default async function FlightsPage({ searchParams }: PageProps<'/flights'>) {
  const params = await searchParams;
  const state = readFlightSearch(params);

  const ready = hasRoute(state);
  let results: FlightSearchResponse | undefined;
  let searchError: ApiError | undefined; // a refused search, shown next to the form
  if (ready) {
    try {
      results = await publicFetch<FlightSearchResponse>('/flights/search', { query: flightSearchQuery(state) });
    } catch (error) {
      // A search the backend refuses (past date, unknown airport, too many infants...) is shown next to the form;
      // anything else (backend down) goes to the error page with "Try again".
      if (isApiError(error) && (error.status === 400 || error.status === 404)) searchError = error;
      else throw error;
    }
  }

  const selectedOutbound =
    results?.tripType === 'ROUND_TRIP' && state.outboundId && state.outboundCabin
      ? await loadSelectedOutbound(state.outboundId, state.outboundCabin, state.from)
      : undefined;

  const filtered = state.minPrice !== undefined || state.maxPrice !== undefined || state.cabinClass !== undefined;
  const clearFilters = flightResultsHref('/flights', {
    ...state,
    minPrice: undefined,
    maxPrice: undefined,
    cabinClass: undefined,
    page: 1,
  });

  return (
    <PageContainer>
      <PageHeader
        title={state.from && state.to ? `Flights from ${state.from} to ${state.to}` : 'Flights'}
        description={
          state.departureDate ? (
            <>
              <DateOnly value={state.departureDate} />
              {isRoundTrip(state) && state.returnDate && (
                <>
                  {' '}
                  to <DateOnly value={state.returnDate} />
                </>
              )}{' '}
              · {partyText(state)}
            </>
          ) : (
            'Find flights for your whole party, one way or round trip.'
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
        <Card className="lg:sticky lg:top-4">
          {/* The key resets the form when the URL changes (back/forward, a page link). */}
          <FlightSearchForm key={JSON.stringify(state)} initial={state} serverErrors={searchError?.fieldErrors} />
        </Card>

        <section aria-label="Search results">
          {!ready ? (
            <EmptyState
              title="Choose where and when"
              description="Pick your departure and arrival airports and your departure date to see the flights with free seats."
            />
          ) : searchError ? (
            <ErrorState title="We couldn't run this search" message={searchErrorText(searchError)} retry={false} />
          ) : (
            results && (
              <FlightResults
                data={results}
                pathname="/flights"
                searchParams={params}
                state={state}
                selectedOutbound={selectedOutbound}
                emptyAction={
                  filtered ? (
                    <ButtonLink href={clearFilters} variant="secondary">
                      Remove the cabin and price filters
                    </ButtonLink>
                  ) : undefined
                }
              />
            )
          )}
        </section>
      </div>
    </PageContainer>
  );
}
