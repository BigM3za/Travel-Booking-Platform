// Owner: Member 1. publicFetch: server-side reads of PUBLIC data that may be cached, for Static and ISR pages
// (published blog posts, public itineraries, author pages...). It sends NO cookies, so the answer is the same
// for everyone and can be cached.
//
//   export const revalidate = 60;                                   // ISR: refresh at most every 60 s
//   const post = await publicFetch<Post>(`/posts/${id}`, { revalidate: 60, notFoundOn404: true });
//
// - With `revalidate`, Next.js caches the answer for that many seconds (ISR). Without it, the request is
//   made on every render (like SSR, but still without the user's cookies).
// - Careful: a Static or ISR page WITHOUT dynamic params is rendered during `next build`, so the backend must
//   be running at build time. Pages with [id] params render on first request instead.
// - Never use it for anything that depends on who is logged in: use serverFetch.
import 'server-only';
import { notFound } from 'next/navigation';
import { resolveBackendUrl } from '../config/backend';
import { isApiError } from './errors';
import { apiPath, fetchOrNetworkError, parseResponse, type Query } from './http';

export interface PublicFetchOptions {
  query?: Query;
  /** Seconds to cache the answer (ISR). Omit for an uncached request on every render. */
  revalidate?: number;
  /** Cache tags, for on-demand revalidation with revalidateTag(). */
  tags?: string[];
  /** Turn a 404 from the backend into the page's not-found UI (Next.js notFound()). */
  notFoundOn404?: boolean;
}

export async function publicFetch<T>(path: string, options: PublicFetchOptions = {}): Promise<T> {
  const cached = options.revalidate !== undefined;
  const response = await fetchOrNetworkError(`${resolveBackendUrl()}${apiPath(path, options.query)}`, {
    headers: { Accept: 'application/json' },
    ...(cached
      ? { next: { revalidate: options.revalidate, tags: options.tags } }
      : { cache: 'no-store' as const }),
  });
  try {
    return await parseResponse<T>(response);
  } catch (error) {
    if (options.notFoundOn404 && isApiError(error) && error.isNotFound) notFound();
    throw error;
  }
}
