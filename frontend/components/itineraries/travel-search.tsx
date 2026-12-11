// Owner: Member 7. ITN-25/26: embed shared search components against the itinerary-specific endpoints.
import Link from 'next/link';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly } from '@/components/ui/format';
import { FlightResults } from '@/components/flights/flight-results';
import { FlightSearchForm } from '@/components/flights/flight-search-form';
import { flightSearchQuery, readFlightSearch, type FlightSearchState } from '@/components/flights/search-params';
import type { FlightDetailsFull, FlightSearchResponse, SelectedOutbound } from '@/components/flights/types';
import { HotelResults } from '@/components/hotels/hotel-results';
import { HotelSearchForm } from '@/components/hotels/hotel-search-form';
import { hotelFilterQuery, readHotelSearch, type HotelSearchState } from '@/components/hotels/search-params';
import type { HotelSearchPage } from '@/components/hotels/types';
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import { errorMessage, isApiError, type ApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Itinerary, ItineraryCityGroup } from './types';
import { ItineraryFlightRouteForm } from './flight-search';
import { cityLabel, type CityNames } from './city-names';

interface ItineraryFlightResults {
  cityId: string;
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  departureDate: string;
  returnDate: string | null;
  destinations: (FlightSearchResponse & { airport: { code: string; name: string } })[];
}

function groupFromQuery(groups: ItineraryCityGroup[], params: SearchParams) {
  const parsed = Number(firstParam(params.group) ?? '1');
  const index = Number.isInteger(parsed) && parsed > 0 ? parsed - 1 : 0;
  const selectedIndex = index < groups.length ? index : 0;
  return { group: groups[selectedIndex], number: selectedIndex + 1 };
}

export async function ItineraryTravelSearch({ itinerary, params, cityNames }: { itinerary: Itinerary; params: SearchParams; cityNames: CityNames }) {
  const selected = groupFromQuery(itinerary.cityGroups, params);
  // The two shared components emit the same URL keys for filters/pagination. The origin identifies a flight search.
  const hotelParams = firstParam(params.from) ? { group: params.group } : params;
  return (
    <div className="space-y-5">
      <Card id="hotel-search">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><CardTitle>Hotels for a city group</CardTitle><p className="mt-1 text-sm text-muted">Search the dates for each consecutive stay in your itinerary.</p></div>
          {itinerary.cityGroups.length > 1 && <nav aria-label="Choose itinerary city group" className="flex flex-wrap gap-2">{itinerary.cityGroups.map((group, index) => <Link key={`${group.cityId}-${group.firstDay}`} href={`/itineraries/${itinerary.id}/edit?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, value]) => typeof value === 'string') as [string, string][]), group: String(index + 1) }).toString()}#hotel-search`} aria-current={selected.group === group ? 'page' : undefined} className={`rounded-md border px-3 py-2 text-sm ${selected.group === group ? 'border-primary bg-primary-soft font-semibold' : 'border-border hover:bg-surface'}`}>Days {group.firstDay}–{group.lastDay}</Link>)}</nav>}
        </div>
        {selected.group ? <HotelSearchForGroup itinerary={itinerary} group={selected.group} groupNumber={selected.number} params={hotelParams} cityNames={cityNames} /> : <p className="mt-4 text-sm text-muted">Add a day with a city before searching for hotels.</p>}
      </Card>

      <Card id="flight-search">
        <CardTitle>Flights for this itinerary</CardTitle>
        {itinerary.days.length === 0 ? <p className="mt-2 text-sm text-muted">Add a first day with a city before searching for flights.</p> : <FlightSearchForItinerary itinerary={itinerary} params={params} cityNames={cityNames} />}
      </Card>
    </div>
  );
}

async function HotelSearchForGroup({ itinerary, group, groupNumber, params, cityNames }: { itinerary: Itinerary; group: ItineraryCityGroup; groupNumber: number; params: SearchParams; cityNames: CityNames }) {
  const search: HotelSearchState = { ...readHotelSearch(params), cityId: group.cityId, countryCode: undefined, checkIn: group.startDate, checkOut: addOneDay(group.endDate) };
  let results: HotelSearchPage | undefined;
  let searchError: string | undefined;
  try {
    results = await serverFetch<HotelSearchPage & { group: unknown; checkIn: string; checkOut: string }>(`/itineraries/${itinerary.id}/hotels`, { query: { ...hotelFilterQuery(search), group: groupNumber } });
  } catch (error) {
    if (isApiError(error) && (error.status === 400 || error.status === 404)) searchError = errorMessage(error);
    else throw error;
  }
  const stay = { checkIn: search.checkIn!, checkOut: search.checkOut!, guests: search.guests, rooms: search.rooms };
  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted">City group {groupNumber}: {cityLabel(cityNames, group.cityId)} · Days {group.firstDay}–{group.lastDay} · <DateOnly value={stay.checkIn} /> to <DateOnly value={stay.checkOut} /></p>
      <HotelSearchForm key={`${group.cityId}-${JSON.stringify(search)}`} initial={search} variant="filters" pathname={`/itineraries/${itinerary.id}/edit`} keep={{ group: String(groupNumber) }} />
      {searchError ? <ErrorState title="Hotel search could not run" message={searchError} retry={false} /> : results ? <HotelResults data={results} pathname={`/itineraries/${itinerary.id}/edit`} searchParams={{ ...params, group: String(groupNumber) }} stay={stay} /> : null}
    </div>
  );
}

async function FlightSearchForItinerary({ itinerary, params, cityNames }: { itinerary: Itinerary; params: SearchParams; cityNames: CityNames }) {
  const pathname = `/itineraries/${itinerary.id}/edit`;
  const parsed = readFlightSearch(params);
  const group = firstParam(params.group);
  const groupParams: Record<string, string> = group ? { group } : {};
  const tripType = firstParam(params.tripType) === 'ROUND_TRIP' ? 'ROUND_TRIP' : 'ONE_WAY';
  // Ignore hotel-only URLs rather than interpreting a hotel page/price/sort as a flight filter.
  const state = { ...(parsed.from ? parsed : readFlightSearch({})), to: undefined, returnDate: tripType === 'ROUND_TRIP' ? parsed.returnDate : undefined };
  const keep = { ...groupParams, tripType };
  const query = flightSearchQuery(state);
  const routeKeep = { ...groupParams };
  if (state.from) {
    for (const key of ['adults', 'children', 'infants', 'cabinClass', 'minPrice', 'maxPrice', 'sort'] as const) {
      const value = query[key];
      if (value !== undefined) routeKeep[key] = String(value);
    }
  }

  let results: ItineraryFlightResults | undefined;
  let searchError: ApiError | undefined;
  if (state.from) {
    try {
      results = await serverFetch<ItineraryFlightResults>(`/itineraries/${itinerary.id}/flights`, { query: { ...query, tripType } });
    } catch (error) {
      if (isApiError(error) && (error.status === 400 || error.status === 404)) searchError = error;
      else throw error;
    }
  }
  const selectedOutbound = results?.tripType === 'ROUND_TRIP' ? await loadSelectedOutbound(state, results) : undefined;
  const clearHref = `${pathname}${group ? `?${new URLSearchParams(groupParams)}` : ''}#flight-search`;
  return (
    <div className="mt-4 space-y-4">
      <p className="text-sm text-muted">Search from your chosen airport to airports in {cityLabel(cityNames, itinerary.days[0].cityId)}, your first day’s city.</p>
      <ItineraryFlightRouteForm
        key={JSON.stringify([state.from, tripType, state.departureDate, state.returnDate, itinerary.startDate, itinerary.endDate])}
        pathname={pathname}
        initial={{ from: state.from ?? '', tripType, departureDate: state.departureDate ?? itinerary.startDate, returnDate: state.returnDate ?? itinerary.endDate ?? '' }}
        keep={routeKeep}
        serverErrors={searchError?.fieldErrors}
      />
      {state.from && (
        <div className="space-y-2 border-t border-border pt-4">
          <h3 className="font-semibold">Flight filters</h3>
          <FlightSearchForm key={JSON.stringify(state)} initial={state} variant="filters" pathname={pathname} keep={keep} serverErrors={searchError?.fieldErrors} />
        </div>
      )}
      {searchError && <ErrorState title="Flight search could not run" message={errorMessage(searchError)} retry={false} />}
      {results && (
        <div className="space-y-4">
          <p className="text-sm text-muted">From {results.departureDate}{results.returnDate ? ` to ${results.returnDate}` : ''} · flights to airports in {cityLabel(cityNames, results.cityId)}</p>
          {results.destinations.filter(({ airport }) => !selectedOutbound || airport.code === selectedOutbound.arrival.airport.code).map((destination) => (
            <section key={destination.airport.code} className="space-y-3 rounded-md border border-border p-4">
              <h3 className="font-semibold">{destination.airport.name} ({destination.airport.code})</h3>
              <FlightResults data={destination} pathname={pathname} searchParams={params} state={state} keep={keep} selectedOutbound={selectedOutbound} />
            </section>
          ))}
        </div>
      )}
      {state.from && <ButtonLink href={clearHref} variant="secondary">Clear flight search</ButtonLink>}
    </div>
  );
}

async function loadSelectedOutbound(state: FlightSearchState, results: ItineraryFlightResults): Promise<SelectedOutbound | undefined> {
  if (!state.outboundId || !state.outboundCabin) return;
  try {
    const flight = await serverFetch<FlightDetailsFull>(`/flights/${state.outboundId}`);
    const cabin = flight.cabins.find((item) => item.cabinClass === state.outboundCabin);
    const servesFirstCity = results.destinations.some(({ airport }) => airport.code === flight.arrival.airport.code);
    if (!flight.bookable || !cabin || !servesFirstCity || flight.departure.airport.code !== state.from ||
      flight.departure.local.slice(0, 10) !== results.departureDate || cabin.seatsRemaining < state.adults + state.children) return;
    return { id: flight.id, flightNumber: flight.flightNumber, airlineName: flight.airline.name, departure: flight.departure, arrival: flight.arrival, cabinClass: cabin.cabinClass, pricePerSeat: cabin.price };
  } catch (error) {
    if (isApiError(error) && error.status === 404) return;
    throw error;
  }
}

function addOneDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + 1));
  return result.toISOString().slice(0, 10);
}
