// GEN-05: list state in the URL.
import { expect, test } from '@playwright/test';
import { firstParam, pageHref, pageWindow, readListParams } from '../../lib/api/pagination';

test('reads page, limit and sort, with safe defaults for bad values', () => {
  expect(readListParams({})).toEqual({ page: 1, limit: undefined, sort: undefined });
  expect(readListParams({ page: '3', limit: '20', sort: '-createdAt' })).toEqual({ page: 3, limit: 20, sort: '-createdAt' });
  expect(readListParams({ page: '0', limit: '999' })).toEqual({ page: 1, limit: undefined, sort: undefined });
  expect(readListParams({ page: 'abc', limit: '2.5' })).toEqual({ page: 1, limit: undefined, sort: undefined });
  expect(readListParams({ page: ['2', '5'] }).page).toBe(2);
  expect(firstParam(undefined)).toBeUndefined();
});

test('page links keep the filters and drop page=1', () => {
  expect(pageHref('/flights', { from: 'CAI', to: 'DXB', page: '3' }, 4)).toBe('/flights?from=CAI&to=DXB&page=4');
  expect(pageHref('/flights', { from: 'CAI', page: '3' }, 1)).toBe('/flights?from=CAI');
  expect(pageHref('/blog', {}, 1)).toBe('/blog');
  expect(pageHref('/blog', { tag: ['a', 'b'], q: undefined }, 2)).toBe('/blog?tag=a&tag=b&page=2');
  expect(pageHref('/blog', new URLSearchParams('q=nile&page=2'), 3)).toBe('/blog?q=nile&page=3');
});

test('page window shows first, last, current and neighbours with gaps', () => {
  expect(pageWindow(1, 1)).toEqual([1]);
  expect(pageWindow(1, 0)).toEqual([]);
  expect(pageWindow(1, 5)).toEqual([1, 2, 'gap', 5]);
  expect(pageWindow(5, 10)).toEqual([1, 'gap', 4, 5, 6, 'gap', 10]);
  expect(pageWindow(3, 10)).toEqual([1, 2, 3, 4, 'gap', 10]); // a one-page gap shows the page
  expect(pageWindow(10, 10)).toEqual([1, 'gap', 9, 10]);
  expect(pageWindow(99, 4)).toEqual([1, 2, 3, 4]);
});
