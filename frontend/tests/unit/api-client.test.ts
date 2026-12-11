// ACC-06, ACC-19, audit section 5: apiClient refreshes once (shared by concurrent requests), retries once,
// and handles a session that is really over. fetch is replaced by a scripted fake backend.
import { expect, test } from '@playwright/test';
import { apiClient, onAuthEvent, type AuthEvent } from '../../lib/api/api-client';
import { ApiError, NETWORK_ERROR } from '../../lib/api/errors';

type Handler = (method: string, url: string, init: RequestInit) => Response | Promise<Response>;

const realFetch = globalThis.fetch;
let calls: { method: string; url: string; init: RequestInit }[] = [];

function fakeBackend(handler: Handler) {
  calls = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    calls.push({ method, url, init });
    return handler(method, url, init);
  }) as typeof fetch;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function error(status: number, code: string) {
  return json(status, { statusCode: status, error: 'x', code, message: code, path: '/', timestamp: '' });
}

const count = (method: string, url: string) => calls.filter((c) => c.method === method && c.url === url).length;

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

test('sends same-origin /api requests with the cookies and a JSON body, and normalises ids', async () => {
  fakeBackend(() => json(201, { _id: 'r1', status: 'OPEN' }));
  const created = await apiClient.post<{ id: string }>('/reports', { body: { targetType: 'POST' }, query: { x: 1 } });
  expect(created).toEqual({ id: 'r1', status: 'OPEN' });
  expect(calls[0].url).toBe('/api/reports?x=1');
  expect(calls[0].init.credentials).toBe('include');
  expect(calls[0].init.body).toBe(JSON.stringify({ targetType: 'POST' }));
  expect(new Headers(calls[0].init.headers).get('Content-Type')).toBe('application/json');
});

test('an expired access cookie: concurrent 401s share ONE refresh, then each request is retried once', async () => {
  let refreshed = false;
  fakeBackend(async (method, url) => {
    if (url === '/api/auth/refresh') {
      await new Promise((resolve) => setTimeout(resolve, 20)); // the refresh takes a moment
      refreshed = true;
      return json(200, { id: 'u1' });
    }
    return refreshed ? json(200, { ok: url }) : error(401, 'INVALID_TOKEN');
  });

  const results = await Promise.all([
    apiClient.get('/notifications'),
    apiClient.get('/users/me'),
    apiClient.get('/flight-bookings'),
  ]);

  expect(results).toEqual([{ ok: '/api/notifications' }, { ok: '/api/users/me' }, { ok: '/api/flight-bookings' }]);
  expect(count('POST', '/api/auth/refresh')).toBe(1);
  expect(count('GET', '/api/notifications')).toBe(2); // the first try and exactly one retry
});

test('a session that is over: logout clears the cookies, the app is told, and the request is retried as a guest', async () => {
  const events: AuthEvent[] = [];
  const unsubscribe = onAuthEvent((event) => events.push(event));
  let loggedOut = false;
  fakeBackend((method, url) => {
    if (url === '/api/auth/logout') {
      loggedOut = true;
      return json(200, { message: 'Logged out' });
    }
    return loggedOut ? json(200, { items: [] }) : error(401, 'SESSION_EXPIRED');
  });

  expect(await apiClient.get('/posts')).toEqual({ items: [] });
  expect(count('POST', '/api/auth/refresh')).toBe(0); // SESSION_EXPIRED is never refreshed
  expect(count('POST', '/api/auth/logout')).toBe(1);
  expect(events).toEqual(['session-expired']);
  unsubscribe();
});

test('a failed refresh also ends the session, and a private endpoint still answers 401', async () => {
  const events: AuthEvent[] = [];
  const unsubscribe = onAuthEvent((event) => events.push(event));
  fakeBackend((method, url) => {
    if (url === '/api/auth/logout') return json(200, {});
    return error(401, url === '/api/auth/refresh' ? 'SESSION_EXPIRED' : 'INVALID_TOKEN');
  });

  const failure = await apiClient.get('/notifications').catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(ApiError);
  expect((failure as ApiError).status).toBe(401);
  expect(count('POST', '/api/auth/refresh')).toBe(1);
  expect(count('GET', '/api/notifications')).toBe(2);
  expect(events).toEqual(['session-expired']);
  unsubscribe();
});

test("'probe' (the AuthProvider's /auth/me): a guest is just a 401, with no logout and no event", async () => {
  const events: AuthEvent[] = [];
  const unsubscribe = onAuthEvent((event) => events.push(event));
  fakeBackend(() => error(401, 'INVALID_TOKEN'));

  const failure = await apiClient.get('/auth/me', { auth: 'probe' }).catch((e: unknown) => e);
  expect((failure as ApiError).status).toBe(401);
  expect(count('POST', '/api/auth/refresh')).toBe(1);
  expect(count('POST', '/api/auth/logout')).toBe(0);
  expect(events).toEqual([]);
  unsubscribe();
});

test('login, refresh and logout themselves never trigger a refresh', async () => {
  fakeBackend(() => error(401, 'INVALID_CREDENTIALS'));
  const failure = await apiClient.post('/auth/login', { body: { email: 'a@b.c', password: 'x' } }).catch((e: unknown) => e);
  expect((failure as ApiError).code).toBe('INVALID_CREDENTIALS');
  expect(calls).toHaveLength(1);
});

test('403 PASSWORD_CHANGE_REQUIRED tells the app to open the change-password page', async () => {
  const events: AuthEvent[] = [];
  const unsubscribe = onAuthEvent((event) => events.push(event));
  fakeBackend(() => error(403, 'PASSWORD_CHANGE_REQUIRED'));
  const failure = await apiClient.get('/users/me').catch((e: unknown) => e);
  expect((failure as ApiError).code).toBe('PASSWORD_CHANGE_REQUIRED');
  expect(events).toEqual(['password-change-required']);
  unsubscribe();
});

test('no answer at all becomes an ApiError with status 0', async () => {
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed');
  }) as typeof fetch;
  const failure = await apiClient.get('/countries').catch((e: unknown) => e);
  expect(failure).toBeInstanceOf(ApiError);
  expect((failure as ApiError).status).toBe(0);
  expect((failure as ApiError).code).toBe(NETWORK_ERROR);
});

test('upload sends one image under the backend field name "image" as multipart', async () => {
  fakeBackend(() => json(201, { _id: 'img1', url: '/uploads/a.png' }));
  const file = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
  expect(await apiClient.upload('/posts/p1/images', file)).toEqual({ id: 'img1', url: '/uploads/a.png' });
  const body = calls[0].init.body as FormData;
  expect(body).toBeInstanceOf(FormData);
  expect(body.get('image')).toBeTruthy();
  expect(new Headers(calls[0].init.headers).get('Content-Type')).toBeNull(); // the browser sets the boundary
});
