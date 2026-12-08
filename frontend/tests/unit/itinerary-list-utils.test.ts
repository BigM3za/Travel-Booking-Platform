import { expect, test } from '@playwright/test';
import { itineraryListHref, readItineraryListParams } from '../../components/itineraries/list-utils';

test('itinerary list query accepts a positive page and known sort values, with safe defaults', () => {
  expect(readItineraryListParams({ page: '3', sort: 'title' })).toEqual({ page: 3, sort: 'title' });
  expect(readItineraryListParams({ page: '0', sort: 'ownerId' })).toEqual({ page: 1, sort: '-updatedAt' });
  expect(readItineraryListParams({ page: ['2', '9'], sort: ['startDate', '-startDate'] })).toEqual({ page: 2, sort: 'startDate' });
});

test('itinerary page links preserve other filters and omit page one', () => {
  expect(itineraryListHref({ page: '3', sort: 'title', visibility: 'PUBLIC' }, 1)).toBe('/itineraries?sort=title&visibility=PUBLIC');
  expect(itineraryListHref({ sort: 'title', visibility: ['PUBLIC', 'PRIVATE'] }, 2)).toBe('/itineraries?sort=title&visibility=PUBLIC&visibility=PRIVATE&page=2');
});
