import { expect, test } from '@playwright/test';
import { apiPath, buildQuery, parseResponse } from '../../lib/api/http';
import { ApiError } from '../../lib/api/errors';

test('buildQuery skips empty values, repeats arrays and sends dates as UTC ISO strings', () => {
  expect(buildQuery()).toBe('');
  expect(buildQuery({ a: undefined, b: null, c: '' })).toBe('');
  expect(buildQuery({ page: 2, unread: true, tag: ['a', 'b'], q: 'cairo hotels' })).toBe('?page=2&unread=true&tag=a&tag=b&q=cairo+hotels');
  expect(buildQuery({ from: new Date(Date.UTC(2026, 10, 25, 8, 0)) })).toBe('?from=2026-11-25T08%3A00%3A00.000Z');
});

test('apiPath always targets /api and refuses absolute URLs', () => {
  expect(apiPath('/notifications', { page: 1 })).toBe('/api/notifications?page=1');
  expect(apiPath('/api/notifications')).toBe('/api/notifications');
  expect(() => apiPath('http://localhost:3000/api/x')).toThrow();
  expect(() => apiPath('//evil.test/api')).toThrow();
  expect(() => apiPath('notifications')).toThrow();
});

test('parseResponse normalises ids on success and throws ApiError on failure', async () => {
  const ok = new Response(JSON.stringify({ _id: '1', name: 'x' }), { status: 200 });
  expect(await parseResponse(ok)).toEqual({ id: '1', name: 'x' });
  expect(await parseResponse(new Response(null, { status: 204 }))).toBeUndefined();
  const failed = new Response(JSON.stringify({ statusCode: 404, code: 'NOT_FOUND', message: 'Not found' }), { status: 404 });
  const error = await parseResponse(failed).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).isNotFound).toBe(true);
});
