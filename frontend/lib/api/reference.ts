// Owner: Member 1. Reference data for the pickers (GEN-12, FLT-02): countries, cities, airports, currencies.
// The lists are small and never change while the app runs, so each list is loaded ONCE per browser tab
// (every page of it, 50 at a time) and kept in memory. A failed load is forgotten, so "Try again" refetches.
//
//   const airports = await referenceData.airports();            // every airport
//   const cities = await referenceData.cities('EG');            // cities in Egypt
import { apiClient } from './api-client';
import type { Query } from './http';
import type { Airport, City, Country, Currency, Paginated } from './types';

/** The backend's largest page size (GEN-05). */
const PAGE_SIZE = 50;
/** A safety stop: reference lists are far smaller than this. */
const MAX_PAGES = 20;

export type FetchPage = <T>(path: string, query: Query) => Promise<Paginated<T>>;

/** Every item of a paginated list, page by page. */
export async function fetchAllPages<T>(fetchPage: FetchPage, path: string, query: Query = {}): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await fetchPage<T>(path, { ...query, page, limit: PAGE_SIZE });
    items.push(...result.items);
    if (page >= result.totalPages) break;
  }
  return items;
}

/** A loader that keeps one promise per list (path + query), and drops it if the load fails. */
export function createReferenceLoader(fetchPage: FetchPage) {
  const cache = new Map<string, Promise<unknown[]>>();

  function load<T>(path: string, query: Query = {}): Promise<T[]> {
    const key = `${path}?${new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '') as [string, string][]).toString()}`;
    let entry = cache.get(key);
    if (!entry) {
      entry = fetchAllPages<T>(fetchPage, path, query).catch((error: unknown) => {
        cache.delete(key);
        throw error;
      });
      cache.set(key, entry);
    }
    return entry as Promise<T[]>;
  }

  return {
    countries: () => load<Country>('/countries'),
    cities: (countryCode?: string) => load<City>('/cities', { countryCode }),
    airports: (countryCode?: string) => load<Airport>('/airports', { countryCode }),
    currencies: () => load<Currency>('/currencies'),
    /** Forget everything (tests). */
    clear: () => cache.clear(),
  };
}

export const referenceData = createReferenceLoader((path, query) => apiClient.get(path, { query }));
