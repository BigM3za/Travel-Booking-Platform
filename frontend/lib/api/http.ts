// Owner: Member 1. Small pieces shared by serverFetch, publicFetch and apiClient.
import { networkError, toApiError } from './errors';
import { normalizeIds } from './normalize';

export type QueryValue = string | number | boolean | Date | null | undefined;
export type Query = Record<string, QueryValue | QueryValue[]>;

/**
 * `?a=1&b=x` from an object. Skips undefined, null and empty strings; arrays repeat the key; dates become
 * ISO strings (the backend stores and expects UTC, A-01).
 */
export function buildQuery(query?: Query): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(query)) {
    for (const value of Array.isArray(raw) ? raw : [raw]) {
      if (value === undefined || value === null || value === '') continue;
      params.append(key, value instanceof Date ? value.toISOString() : String(value));
    }
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

/**
 * The API path for a backend endpoint, always under /api. Members pass paths as in Swagger without the
 * prefix: '/notifications', '/flights/search'. Full URLs are refused: nobody calls the backend URL directly.
 */
export function apiPath(path: string, query?: Query): string {
  if (!path.startsWith('/') || path.startsWith('//') || /^\/?[a-z][a-z0-9+.-]*:/i.test(path)) {
    throw new Error(`API paths must start with "/" and be relative (got "${path}")`);
  }
  const withoutPrefix = path === '/api' || path.startsWith('/api/') ? path.slice(4) : path;
  return `/api${withoutPrefix}${buildQuery(query)}`;
}

/** JSON request body and headers, or a FormData body (the browser sets its multipart boundary). */
export function encodeBody(body: unknown, headers: Headers): BodyInit | undefined {
  if (body === undefined) return undefined;
  if (body instanceof FormData) return body;
  headers.set('Content-Type', 'application/json');
  return JSON.stringify(body);
}

/** Calls fetch and turns "no answer at all" into an ApiError with status 0. */
export async function fetchOrNetworkError(input: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    // An abort is the caller's decision, not a network problem: let it through unchanged.
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw networkError();
  }
}

/** Parses a response: the normalised JSON body on success, an ApiError otherwise. 204 gives undefined. */
export async function parseResponse<T>(response: Response): Promise<T> {
  const text = response.status === 204 ? '' : await response.text();
  let body: unknown = undefined;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!response.ok) throw toApiError(response.status, body);
  return normalizeIds<T>(body);
}
