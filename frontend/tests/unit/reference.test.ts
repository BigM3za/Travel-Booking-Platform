// GEN-12, FLT-02: reference lists are loaded completely, once, and retried after a failure.
import { expect, test } from '@playwright/test';
import { createReferenceLoader, fetchAllPages, type FetchPage } from '../../lib/api/reference';
import type { Query } from '../../lib/api/http';

function pagedBackend(total: number) {
  const calls: { path: string; query: Query }[] = [];
  const fetchPage = (async (path: string, query: Query) => {
    calls.push({ path, query });
    const page = Number(query.page);
    const limit = Number(query.limit);
    const all = Array.from({ length: total }, (_, i) => ({ id: String(i + 1), countryCode: query.countryCode }));
    return { items: all.slice((page - 1) * limit, page * limit), page, limit, total, totalPages: Math.ceil(total / limit) };
  }) as FetchPage;
  return { calls, fetchPage };
}

test('reads every page, 50 at a time', async () => {
  const { calls, fetchPage } = pagedBackend(120);
  const items = await fetchAllPages(fetchPage, '/airports');
  expect(items).toHaveLength(120);
  expect(calls.map((c) => c.query.page)).toEqual([1, 2, 3]);
  expect(calls.every((c) => c.query.limit === 50)).toBe(true);
});

test('an empty list is one request', async () => {
  const { calls, fetchPage } = pagedBackend(0);
  expect(await fetchAllPages(fetchPage, '/countries')).toEqual([]);
  expect(calls).toHaveLength(1);
});

test('each list is loaded once, even by concurrent callers; filters are separate lists', async () => {
  const { calls, fetchPage } = pagedBackend(8);
  const loader = createReferenceLoader(fetchPage);
  const [a, b] = await Promise.all([loader.countries(), loader.countries()]);
  expect(a).toBe(b);
  await loader.cities('EG');
  await loader.cities('EG');
  await loader.cities('AE');
  expect(calls.map((c) => `${c.path}:${c.query.countryCode ?? ''}`)).toEqual(['/countries:', '/cities:EG', '/cities:AE']);
});

test('a failed load is forgotten, so the next call tries again', async () => {
  let fail = true;
  const loader = createReferenceLoader((async () => {
    if (fail) throw new Error('down');
    return { items: [{ id: 'USD' }], page: 1, limit: 50, total: 1, totalPages: 1 };
  }) as FetchPage);
  await expect(loader.currencies()).rejects.toThrow('down');
  fail = false;
  await expect(loader.currencies()).resolves.toEqual([{ id: 'USD' }]);
});
