// Owner: Member 5. Display names for the hotel pages: the searched city or country (/hotels title) and a hotel's
// city and country (/hotels/[id]). Server-only. The reference lists are tiny and never change while the app runs,
// so they are cached for an hour (publicFetch with revalidate) and shared by every visitor. A failed lookup
// returns undefined, so the page falls back to a generic title or the raw code.
import 'server-only';
import { cache } from 'react';
import { publicFetch } from '@/lib/api/public-fetch';
import { fetchAllPages } from '@/lib/api/reference';
import type { City, Country, Paginated } from '@/lib/api/types';

const ONE_HOUR = 3600;

const list = cache(<T,>(path: string): Promise<T[]> =>
  fetchAllPages<T>((p, query) => publicFetch<Paginated<never>>(p, { query, revalidate: ONE_HOUR }), path),
);

async function safely<T>(lookup: () => Promise<T | undefined>): Promise<T | undefined> {
  try {
    return await lookup();
  } catch {
    return undefined; // a nicety: the page still renders with the code
  }
}

/** "Cairo", or undefined. */
export function cityName(cityId: string | undefined): Promise<string | undefined> {
  if (!cityId) return Promise.resolve(undefined);
  return safely(async () => (await list<City>('/cities')).find((c) => c.cityId === cityId)?.name);
}

/** The city's IANA time zone ("Africa/Cairo"), or undefined: the hotel's "today" is in this zone (A-02). */
export function cityTimezone(cityId: string | undefined): Promise<string | undefined> {
  if (!cityId) return Promise.resolve(undefined);
  return safely(async () => (await list<City>('/cities')).find((c) => c.cityId === cityId)?.timezone);
}

/** "Egypt", or undefined. */
export function countryName(countryCode: string | undefined): Promise<string | undefined> {
  if (!countryCode) return Promise.resolve(undefined);
  return safely(async () => (await list<Country>('/countries')).find((c) => c.code === countryCode)?.name);
}

/** The searched place for the /hotels title: the city if there is one, else the country. */
export function placeName(cityId?: string, countryCode?: string): Promise<string | undefined> {
  return cityId ? cityName(cityId) : countryName(countryCode);
}
