// Owner: Member 1. serverFetch: how SERVER components and server actions call the backend for the
// logged-in user's data (SSR pages: bookings, dashboards, notifications...).
//
//   const page = await serverFetch<NotificationPage>('/notifications', { query: { page } });
//   const booking = await serverFetch<FlightBooking>(`/flight-bookings/${id}`, { notFoundOn404: true });
//
// - It forwards ONLY the two login cookies of the incoming request to the backend (ACC-19). It never reads,
//   logs or decodes them.
// - It is never cached (cache: 'no-store'): the answer depends on who is asking. Calling it makes the page
//   dynamic (SSR), which is what private pages need. For public, cacheable data use publicFetch.
// - Server components cannot set cookies, so serverFetch does not refresh: proxy.ts refreshes an expired
//   access cookie before the page renders. A 401 here means the session is really over.
// - The browser never sees BACKEND_URL; the request goes straight from the Next.js server to the backend.
import 'server-only';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { resolveBackendUrl } from '../config/backend';
import { AUTH_COOKIES } from '../auth/cookies';
import { isApiError } from './errors';
import { apiPath, encodeBody, fetchOrNetworkError, parseResponse, type Query } from './http';

export interface ServerFetchOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  /** Turn a 404 from the backend into the page's not-found UI (Next.js notFound()). */
  notFoundOn404?: boolean;
}

/** The Cookie header for the backend: only access_token and refresh_token, nothing else. */
export async function forwardedCookieHeader(): Promise<string | undefined> {
  const store = await cookies();
  const pairs = AUTH_COOKIES.flatMap((name) => {
    const cookie = store.get(name);
    return cookie ? [`${name}=${cookie.value}`] : [];
  });
  return pairs.length > 0 ? pairs.join('; ') : undefined;
}

export async function serverFetch<T>(path: string, options: ServerFetchOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  const cookieHeader = await forwardedCookieHeader();
  if (cookieHeader) headers.set('Cookie', cookieHeader);

  const response = await fetchOrNetworkError(`${resolveBackendUrl()}${apiPath(path, options.query)}`, {
    method: options.method ?? 'GET',
    headers,
    body: encodeBody(options.body, headers),
    cache: 'no-store',
  });
  try {
    return await parseResponse<T>(response);
  } catch (error) {
    if (options.notFoundOn404 && isApiError(error) && error.isNotFound) notFound();
    throw error;
  }
}
