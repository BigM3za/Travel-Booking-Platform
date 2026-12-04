// Owner: Member 7. ITN-25/26: embed the shared hotel search and expose the itinerary-specific flight endpoint.
import Link from 'next/link';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly, LocalTime, Money } from '@/components/ui/format';
import { HotelResults } from '@/components/hotels/hotel-results';
import { HotelSearchForm } from '@/components/hotels/hotel-search-form';
import { hotelFilterQuery, readHotelSearch, type HotelSearchState } from '@/components/hotels/search-params';
import type { HotelSearchPage } from '@/components/hotels/types';
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Itinerary, ItineraryCityGroup } from './types';
import { ItineraryFlightSearchForm, ClearFlightSearch } from './flight-search';
import { cityLabel, type CityNames } from './city-names';

interface FlightResult {
  id: string;
  flightNumber: string;
  airline: { name: string; code: string };
  departure: { airport: { code: string; name: string }; local: string };
  arrival: { airport: { code: string; name: string }; local: string };
  durationMinutes: number;
  fromPrice: number;
  currency: string;
}

interface FlightPage { items: FlightResult[]; page: number; limit: number; total: number; totalPages: number }
interface ItineraryFlightResults {
  itineraryId: string;
  cityId: string;
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  departureDate: string;
  returnDate: string | null;
  destinations: { airport: { code: string; name: string }; outbound: FlightPage; return?: FlightPage }[];
}

function groupFromQuery(groups: ItineraryCityGroup[], params: SearchParams) {
  const parsed = Number(firstParam(params.group) ?? '1');
  const index = Number.isInteger(parsed) && parsed > 0 ? parsed - 1 : 0;
  const selectedIndex = index < groups.length ? index : 0;
  return { group: groups[selectedIndex], number: selectedIndex + 1 };
}

export async function ItineraryTravelSearch({ itinerary, params, cityNames }: { itinerary: Itinerary; params: SearchParams; cityNames: CityNames }) {
  const selected = groupFromQuery(itinerary.cityGroups, params);
  return (
    <div className="space-y-5">
      <Card id="hotel-search">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><CardTitle>Hotels for a city group</CardTitle><p className="mt-1 text-sm text-muted">Search the dates for each consecutive stay in your itinerary.</p></div>
          {itinerary.cityGroups.length > 1 && <nav aria-label="Choose itinerary city group" className="flex flex-wrap gap-2">{itinerary.cityGroups.map((group, index) => <Link key={`${group.cityId}-${group.firstDay}`} href={`/itineraries/${itinerary.id}/edit?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, value]) => typeof value === 'string') as [string, string][]), group: String(index + 1) }).toString()}#hotel-search`} aria-current={selected.group === group ? 'page' : undefined} className={`rounded-md border px-3 py-2 text-sm ${selected.group === group ? 'border-primary bg-primary-soft font-semibold' : 'border-border hover:bg-surface'}`}>Days {group.firstDay}–{group.lastDay}</Link>)}</nav>}
        </div>
        {selected.group ? <HotelSearchForGroup itinerary={itinerary} group={selected.group} groupNumber={selected.number} params={params} cityNames={cityNames} /> : <p className="mt-4 text-sm text-muted">Add a day with a city before searching for hotels.</p>}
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
  const from = firstParam(params.from)?.toUpperCase();
  const query: Record<string, string | number | undefined> = {
    from,
    tripType: firstParam(params.tripType) === 'ROUND_TRIP' ? 'ROUND_TRIP' : 'ONE_WAY',
    departureDate: firstParam(params.departureDate),
    returnDate: firstParam(params.returnDate),
    adults: Number(firstParam(params.adults)) || 1,
    children: Number(firstParam(params.children)) || 0,
    infants: Number(firstParam(params.infants)) || 0,
    cabinClass: firstParam(params.cabinClass) || undefined,
  };
  let results: ItineraryFlightResults | undefined;
  let searchError: string | undefined;
  if (from) {
    try {
      results = await serverFetch<ItineraryFlightResults>(`/itineraries/${itinerary.id}/flights`, { query });
    } catch (error) {
      if (isApiError(error) && (error.status === 400 || error.status === 404)) searchError = errorMessage(error);
      else throw error;
    }
  }
  return (
    <div className="mt-4 space-y-4">
      <ItineraryFlightSearchForm itineraryId={itinerary.id} initial={{ from: from ?? '', tripType: query.tripType as 'ONE_WAY' | 'ROUND_TRIP', departureDate: String(query.departureDate ?? itinerary.startDate), returnDate: String(query.returnDate ?? itinerary.endDate ?? ''), adults: Number(query.adults), children: Number(query.children), infants: Number(query.infants), cabinClass: String(query.cabinClass ?? '') }} />
      {searchError && <ErrorState title="Flight search could not run" message={searchError} retry={false} />}
      {results && <div className="space-y-4"><p className="text-sm text-muted">From {results.departureDate}{results.returnDate ? ` to ${results.returnDate}` : ''} · flights to airports in {cityLabel(cityNames, results.cityId)}</p>{results.destinations.map((destination) => <section key={destination.airport.code} className="rounded-md border border-border p-4"><h3 className="font-semibold">{destination.airport.name} ({destination.airport.code})</h3><FlightList title="Outbound" flights={destination.outbound.items} />{destination.return && <FlightList title="Return" flights={destination.return.items} />}</section>)}</div>}
      {searchError && <ClearFlightSearch itineraryId={itinerary.id} />}
    </div>
  );
}

function FlightList({ title, flights }: { title: string; flights: FlightResult[] }) {
  return <div className="mt-3"><h4 className="text-sm font-semibold">{title}</h4>{flights.length ? <ul className="mt-2 space-y-2">{flights.map((flight) => <li key={flight.id} className="flex flex-wrap justify-between gap-2 rounded bg-surface p-3 text-sm"><span><strong>{flight.airline.code}{flight.flightNumber}</strong> · {flight.departure.airport.code} <LocalTime value={flight.departure.local} /> → {flight.arrival.airport.code} <LocalTime value={flight.arrival.local} /></span><span><Money amount={flight.fromPrice} currency={flight.currency} /> · {Math.floor(flight.durationMinutes / 60)}h {flight.durationMinutes % 60}m</span></li>)}</ul> : <p className="mt-2 text-sm text-muted">No flights found for this direction.</p>}</div>;
}

function addOneDay(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + 1));
  return result.toISOString().slice(0, 10);
}
