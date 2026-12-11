// Owner: Member 1. The decisions behind proxy.ts, as pure functions so they can be unit-tested.
// The proxy only checks whether login cookies are PRESENT; it never reads or decodes them (ACC-19).
import { ACCESS_TOKEN_COOKIE, AUTH_COOKIES } from './cookies';
import { isProtectedPath } from './routes';

export type ProxyAction =
  /** Continue to the page unchanged. */
  | { kind: 'next' }
  /** The access cookie expired (15 min) but the session may live on: refresh before rendering. */
  | { kind: 'refresh' }
  /** A guest on a private page: send them to /login?returnTo=... (ACC-10). */
  | { kind: 'login' };

export function decideProxyAction(input: {
  pathname: string;
  hasAccessCookie: boolean;
  hasRefreshCookie: boolean;
  /** Link prefetches never refresh: the real navigation will, so two rotations never race. */
  isPrefetch: boolean;
  /**
   * A server function call (a POST with a Next-Action header) is not a page view: redirecting it to /login is
   * useless, and each server function checks the user itself. A-69: the account page clears cached public pages
   * right after deactivation, when the login cookies are already gone.
   */
  isServerAction?: boolean;
}): ProxyAction {
  if (input.hasAccessCookie) return { kind: 'next' };
  if (input.hasRefreshCookie) return input.isPrefetch ? { kind: 'next' } : { kind: 'refresh' };
  if (input.isServerAction) return { kind: 'next' };
  return isProtectedPath(input.pathname) ? { kind: 'login' } : { kind: 'next' };
}

/** name and value of a Set-Cookie header (everything before the first ';'). */
export function parseSetCookie(header: string): { name: string; value: string } | null {
  const pair = header.split(';', 1)[0];
  const equals = pair.indexOf('=');
  if (equals <= 0) return null;
  return { name: pair.slice(0, equals).trim(), value: pair.slice(equals + 1).trim() };
}

/**
 * The incoming request's Cookie header with the login cookies replaced by the freshly refreshed ones, so
 * server components rendering THIS request already see the new session. Other cookies are kept.
 */
export function replaceAuthCookies(cookieHeader: string | null, setCookieHeaders: string[]): string {
  const fresh = new Map<string, string>();
  for (const header of setCookieHeaders) {
    const cookie = parseSetCookie(header);
    if (cookie && (AUTH_COOKIES as readonly string[]).includes(cookie.name)) fresh.set(cookie.name, cookie.value);
  }
  const kept = (cookieHeader ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .filter((part) => !fresh.has(part.split('=', 1)[0].trim()));
  return [...kept, ...[...fresh].map(([name, value]) => `${name}=${value}`)].join('; ');
}

/** True if the refresh answer carried a new access cookie. */
export function hasFreshAccessCookie(setCookieHeaders: string[]): boolean {
  return setCookieHeaders.some((header) => {
    const cookie = parseSetCookie(header);
    return cookie?.name === ACCESS_TOKEN_COOKIE && cookie.value.length > 0;
  });
}
