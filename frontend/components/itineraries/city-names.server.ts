import 'server-only';
// Owner: Member 7. Public reference data is cached; itinerary data remains request-specific.
import { publicFetch } from '@/lib/api/public-fetch';
import type { City, Paginated } from '@/lib/api/types';
import { loadCityNames, type CityNames } from './city-names';

const REFERENCE_REVALIDATE_SECONDS = 60 * 60;

export function getItineraryCityNames(countryCodes: string[], cityIds: string[]): Promise<CityNames> {
  return loadCityNames((countryCode, page, limit) =>
    publicFetch<Paginated<City>>('/cities', {
      query: { countryCode, page, limit },
      revalidate: REFERENCE_REVALIDATE_SECONDS,
    }), countryCodes, cityIds);
}
