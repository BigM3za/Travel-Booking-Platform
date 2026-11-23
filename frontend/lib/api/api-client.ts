// Owner: Member 1. apiClient: how CLIENT components call the backend (GEN-13: the backend still checks
// everything). It calls /api on the frontend's own origin; Next.js forwards it to the backend, and the browser
// attaches the httpOnly login cookies (ACC-19). Our code never sees a token.
//
//   const flights = await apiClient.get<Paginated<Flight>>('/flights/search', { query: { from: 'CAI' } });
//   await apiClient.post('/reports', { body: { targetType: 'POST', targetId, reason } });
//   await apiClient.upload(`/posts/${id}/images`, file);   // GEN-08, multipart field "image"
//
// Session handling (audit section 5):
// - A 401 (except SESSION_EXPIRED) means the 15-minute access cookie ran out: apiClient refreshes ONCE, then
//   retries the request once. Refresh rotates the refresh cookie, so only one refresh may run at a time:
//   every request that hits a 401 meanwhile waits for the same refresh.
// - If the session is really over (SESSION_EXPIRED, or the refresh fails), apiClient clears the stale cookies
//   with /auth/logout, tells the app (onAuthEvent 'session-expired': the AuthProvider sends the user to
//   /login?returnTo=...), and retries once as a guest, so public data still loads.
// - 403 PASSWORD_CHANGE_REQUIRED (ACC-07a, ACC-08) emits 'password-change-required'.
import { ApiError } from './errors';
import { apiPath, encodeBody, fetchOrNetworkError, parseResponse, type Query } from './http';

export interface RequestOptions {
  query?: Query;
  /** JSON-serialisable body, or FormData for uploads. */
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
  /**
   * 'probe': used for GET /auth/me by the AuthProvider. A 401 still tries one refresh, but a failure only
   * means "guest": no logout call and no session-expired event.
   */
  auth?: 'default' | 'probe';
}

export type AuthEvent = 'session-expired' | 'password-change-required';
type Listener = (event: AuthEvent) => void;

const listeners = new Set<Listener>();

/** Subscribe to session events. Returns the unsubscribe function. */
export function onAuthEvent(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event: AuthEvent) {
  for (const listener of listeners) listener(event);
}

/** Endpoints that must never trigger a refresh or a retry. */
const SESSION_PATHS = new Set(['/api/auth/login', '/api/auth/refresh', '/api/auth/logout', '/api/auth/register']);

let refreshing: Promise<boolean> | null = null;

/** Single-flight refresh: concurrent callers share one POST /api/auth/refresh. Resolves to true on success. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Clears the session cookies (idempotent on the backend, works with expired cookies). */
async function clearSession(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const url = apiPath(path, options.query);
  const send = () => {
    const headers = new Headers(options.headers);
    headers.set('Accept', 'application/json');
    return fetchOrNetworkError(url, {
      method,
      headers,
      body: encodeBody(options.body, headers),
      credentials: 'include',
      cache: 'no-store',
      signal: options.signal,
    });
  };

  const sessionPath = SESSION_PATHS.has(url.split('?')[0]);
  let response = await send();

  if (response.status === 401 && !sessionPath) {
    const code = await peekCode(response);
    const refreshed = code !== 'SESSION_EXPIRED' && (await refreshSession());
    if (refreshed) {
      response = await send();
    } else if (options.auth !== 'probe') {
      await clearSession();
      emit('session-expired');
      response = await send(); // now as a guest: public endpoints still answer
    }
  }

  if (response.status === 403 && !sessionPath && (await peekCode(response)) === 'PASSWORD_CHANGE_REQUIRED') {
    emit('password-change-required');
  }

  return parseResponse<T>(response);
}

/** Reads the error code without consuming the body that parseResponse needs later. */
async function peekCode(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.clone().json()) as { code?: unknown };
    return typeof body.code === 'string' ? body.code : undefined;
  } catch {
    return undefined;
  }
}

/** The image field name of every upload endpoint (backend uploads/image-upload.ts, GEN-08). */
export const IMAGE_FIELD = 'image';

export const apiClient = {
  get: <T>(path: string, options?: Omit<RequestOptions, 'body'>) => request<T>('GET', path, options),
  post: <T>(path: string, options?: RequestOptions) => request<T>('POST', path, options),
  put: <T>(path: string, options?: RequestOptions) => request<T>('PUT', path, options),
  patch: <T>(path: string, options?: RequestOptions) => request<T>('PATCH', path, options),
  delete: <T>(path: string, options?: RequestOptions) => request<T>('DELETE', path, options),
  /** POSTs one image as multipart/form-data under the backend's field name (GEN-08). */
  upload: <T>(path: string, file: Blob, options?: Omit<RequestOptions, 'body'>) => {
    const body = new FormData();
    body.append(IMAGE_FIELD, file);
    return request<T>('POST', path, { ...options, body });
  },
};

export { ApiError };
