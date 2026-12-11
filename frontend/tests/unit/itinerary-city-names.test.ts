// Owner: Member 7. ITN-03, ITN-05, ITN-09: display reference city names in itinerary views.
import { expect, test } from '@playwright/test';
import { cityLabel, cityNameMap, loadCityNames, type CityPageFetcher } from '../../components/itineraries/city-names';

const city = (cityId: string, name: string) => ({ id: cityId, cityId, name, countryCode: 'EG', timezone: 'Africa/Cairo' });

test('resolves requested cities beyond the first reference-data page', async () => {
  const calls: { countryCode: string; page: number; limit: number }[] = [];
  const fetchPage: CityPageFetcher = async (countryCode, page, limit) => {
    calls.push({ countryCode, page, limit });
    const items = page === 1
      ? Array.from({ length: 50 }, (_, index) => city(`city_${index}`, `City ${index}`))
      : [city('new_york', 'New York')];
    return { items, page, limit, total: 51, totalPages: 2 };
  };

  const names = await loadCityNames(fetchPage, ['eg', 'EG'], ['new_york']);

  expect(names).toEqual({ new_york: 'New York' });
  expect(calls.map((call) => call.page)).toEqual([1, 2]);
  expect(calls.every((call) => call.countryCode === 'EG' && call.limit === 50)).toBeTruthy();
});

test('maps only requested ids and uses the id only when reference data has no match', () => {
  const names = cityNameMap([city('cairo', 'Cairo'), city('giza', 'Giza')], ['cairo']);
  expect(names).toEqual({ cairo: 'Cairo' });
  expect(cityLabel(names, 'cairo')).toBe('Cairo');
  expect(cityLabel(names, 'unknown_city')).toBe('unknown_city');
});
