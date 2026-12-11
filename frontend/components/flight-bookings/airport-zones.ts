// Owner: Member 4. Server helper: airport code -> IANA zone, for showing flight times in local time (GEN-06).
// Booking responses carry airport codes but no zones. GET /api/airports is public reference data with no
// code filter, so every page is read (50 at a time, Member 1's fetchAllPages) and cached for an hour.
// It never fails the page: on any error the map is empty and times fall back to the backend's local strings.
import type { Query } from '@/lib/api/http';
import { publicFetch } from '@/lib/api/public-fetch';
import { fetchAllPages } from '@/lib/api/reference';
import type { Airport, Paginated } from '@/lib/api/types';
import { airportZoneMap } from './booking-list-utils';

export async function loadAirportZones(): Promise<Map<string, string>> {
  try {
    const airports = await fetchAllPages<Airport>(
      <T,>(path: string, query: Query) => publicFetch<Paginated<T>>(path, { query, revalidate: 3600 }),
      '/airports',
    );
    return airportZoneMap(airports);
  } catch {
    return new Map();
  }
}
