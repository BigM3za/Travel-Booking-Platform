// Owner: Member 7. Resolve itinerary city ids against every needed reference-data page.
import type { City, Paginated } from '@/lib/api/types';

const PAGE_SIZE = 50;
const MAX_PAGES = 20;

export type CityPageFetcher = (countryCode: string, page: number, limit: number) => Promise<Paginated<City>>;
export type CityNames = Record<string, string>;

export function cityNameMap(cities: Pick<City, 'cityId' | 'name'>[], wantedIds: string[]): CityNames {
  const wanted = new Set(wantedIds);
  return Object.fromEntries(cities.filter((city) => wanted.has(city.cityId)).map((city) => [city.cityId, city.name]));
}

export function cityLabel(names: CityNames, id: string): string {
  return names[id] ?? id;
}

/** Fetches pages only until all requested city ids are found or the country list is exhausted. */
export async function loadCityNames(
  fetchPage: CityPageFetcher,
  countryCodes: string[],
  cityIds: string[],
): Promise<CityNames> {
  const wanted = new Set(cityIds);
  const names: CityNames = {};
  if (wanted.size === 0) return names;

  const countries = [...new Set(countryCodes.map((code) => code.toUpperCase()))];
  for (const countryCode of countries) {
    let totalPages = 1;
    for (let page = 1; page <= Math.min(totalPages, MAX_PAGES); page += 1) {
      const result = await fetchPage(countryCode, page, PAGE_SIZE);
      totalPages = result.totalPages;
      for (const city of result.items) {
        if (wanted.has(city.cityId)) names[city.cityId] = city.name;
      }
      if (Object.keys(names).length >= wanted.size) return names;
    }
  }
  return names;
}
