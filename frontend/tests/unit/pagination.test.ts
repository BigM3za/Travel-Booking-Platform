// GEN-05: list state in the URL.
import { expect, test } from '@playwright/test';
import { firstParam, readListParams } from '../../lib/api/pagination';

test('reads page, limit and sort, with safe defaults for bad values', () => {
  expect(readListParams({})).toEqual({ page: 1, limit: undefined, sort: undefined });
  expect(readListParams({ page: '3', limit: '20', sort: '-createdAt' })).toEqual({ page: 3, limit: 20, sort: '-createdAt' });
  expect(readListParams({ page: '0', limit: '999' })).toEqual({ page: 1, limit: undefined, sort: undefined });
  expect(readListParams({ page: 'abc', limit: '2.5' })).toEqual({ page: 1, limit: undefined, sort: undefined });
  expect(readListParams({ page: ['2', '5'] }).page).toBe(2);
  expect(firstParam(undefined)).toBeUndefined();
});
