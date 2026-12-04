// Owner: Member 7. ITN-21 URL state for public itinerary search.
import { expect, test } from '@playwright/test';
import { hasExploreFilters, readExploreState } from '../../components/itineraries/explore-utils';

test('reads and normalises public itinerary filters from the URL', () => {
  expect(readExploreState({ q: '  Cairo ', country: 'eg', city: 'cairo', minDays: '2', maxDays: '8', page: '3' })).toEqual({
    q: 'Cairo', country: 'EG', city: 'cairo', minDays: 2, maxDays: 8, page: 3,
  });
});

test('ignores invalid ranges, page numbers and blank filters safely', () => {
  expect(readExploreState({ q: ' ', minDays: '8', maxDays: '2', page: '-1' })).toEqual({
    q: undefined, country: undefined, city: undefined, page: 1,
  });
  expect(readExploreState({ minDays: '0', maxDays: '61', page: 'abc' })).toEqual({
    q: undefined, country: undefined, city: undefined, minDays: undefined, maxDays: undefined, page: 1,
  });
});

test('reports whether any search filters are active', () => {
  expect(hasExploreFilters(readExploreState({ page: '2' }))).toBe(false);
  expect(hasExploreFilters(readExploreState({ city: 'cairo' }))).toBe(true);
});
