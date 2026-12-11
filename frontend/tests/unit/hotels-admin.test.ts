// Owner: Member 5. The administrator's hotel list (components/hotels/admin/admin-hotels.ts): the URL filters and the
// GET /api/hotels query they become (HTL-01, ACC-15). Pure logic, no browser.
import { expect, test } from '@playwright/test';
import {
  adminHotelsHref,
  adminHotelsQuery,
  hotelListState,
  isFiltered,
  readAdminHotelFilters,
} from '../../components/hotels/admin/admin-hotels';

test('reads the filters from the URL and drops anything unknown', () => {
  expect(
    readAdminHotelFilters({ status: ' Inactive ', search: '  nile ', countryCode: 'eg', cityId: 'cairo', sort: '-ratingAvg' }),
  ).toEqual({ status: 'inactive', search: 'nile', countryCode: 'EG', cityId: 'cairo', sort: '-ratingAvg' });

  // An unknown status or sort, a bad country code, blanks and the default sort all mean "not set".
  expect(readAdminHotelFilters({ status: 'deleted', search: '   ', countryCode: 'Egypt!', sort: 'price' })).toEqual({
    status: undefined,
    search: undefined,
    countryCode: undefined,
    cityId: undefined,
    sort: undefined,
  });
  expect(readAdminHotelFilters({ sort: 'name' }).sort).toBeUndefined();
  expect(readAdminHotelFilters({ search: ['first', 'second'] }).search).toBe('first');
  expect(readAdminHotelFilters({ search: 'x'.repeat(150) }).search).toHaveLength(100);
});

test('builds the backend query: 20 per page, by name unless another sort is chosen', () => {
  expect(adminHotelsQuery({}, 1)).toEqual({
    page: 1,
    limit: 20,
    search: undefined,
    countryCode: undefined,
    cityId: undefined,
    isActive: undefined,
    sort: 'name',
  });
  expect(adminHotelsQuery({ status: 'active', search: 'nile', sort: '-createdAt' }, 3)).toMatchObject({
    page: 3,
    search: 'nile',
    isActive: 'true',
    sort: '-createdAt',
  });
  expect(adminHotelsQuery({ status: 'inactive' }, 1).isActive).toBe('false');
});

test('links keep the filters that are set and start on page 1', () => {
  expect(adminHotelsHref({})).toBe('/admin/hotels');
  expect(adminHotelsHref({ status: 'inactive', countryCode: 'EG', cityId: 'cairo' })).toBe(
    '/admin/hotels?status=inactive&countryCode=EG&cityId=cairo',
  );
  expect(adminHotelsHref({ search: 'palm creek', sort: '-starClass' }, 2)).toBe('/admin/hotels?search=palm+creek&sort=-starClass&page=2');
});

test('tells rows, an empty list, no match and a page past the end apart', () => {
  expect(isFiltered({ sort: '-ratingAvg' })).toBe(false);
  expect(isFiltered({ cityId: 'cairo' })).toBe(true);
  expect(hotelListState({ items: [{}], total: 1 }, false)).toBe('rows');
  expect(hotelListState({ items: [], total: 0 }, false)).toBe('empty');
  expect(hotelListState({ items: [], total: 0 }, true)).toBe('no-match');
  expect(hotelListState({ items: [], total: 25 }, false)).toBe('past-the-end');
});
