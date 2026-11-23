// Owner: Member 1. Which pages need a login (ACC-10), where each role lands, and safe returnTo handling.
// Pure functions (no Next.js imports), shared by proxy.ts, server helpers and client components.
import type { Account, Role } from '../api/types';

/** Each role's home page (Milestone 2 work plan, Member 2's role-based redirect after login). */
export const ROLE_HOME: Record<Role, string> = {
  USER: '/',
  ADMIN: '/admin',
  AIRLINE_MODERATOR: '/airline',
  HOTEL_MODERATOR: '/hotel',
};

export function roleHome(role: Role): string {
  return ROLE_HOME[role] ?? '/';
}

export const LOGIN_PATH = '/login';
export const CHANGE_PASSWORD_PATH = '/account/password';
export const FORBIDDEN_PATH = '/forbidden';

/** Set by proxy.ts on every page request: the path + query being rendered (for returnTo links). */
export const CURRENT_PATH_HEADER = 'x-current-path';

/** First-level sections that are private as a whole. `/hotel` (moderator) is private; `/hotels` is public. */
const PRIVATE_SECTIONS = new Set([
  'account',
  'admin',
  'airline',
  'hotel',
  'bookings',
  'checkout',
  'itineraries',
  'notifications',
]);

/**
 * True for pages that only logged-in users may open (ACC-10), from the work plan's route tables:
 * /account, /admin, /airline, /hotel, /bookings, /checkout, /itineraries, /notifications (and below),
 * /blog/new, /blog/mine, /blog/[id]/edit, /flights/[id]/book, /hotels/[id]/book.
 * Public: /, /flights, /flights/[id], /hotels, /hotels/[id], /explore, /blog, /blog/[id], /authors/[id], /login...
 */
export function isProtectedPath(pathname: string): boolean {
  const segments = pathname.split('/').filter(Boolean);
  const [first, second, third] = segments;
  if (!first) return false;
  if (PRIVATE_SECTIONS.has(first)) return true;
  if (first === 'blog') return second === 'new' || second === 'mine' || (segments.length === 3 && third === 'edit');
  if (first === 'flights' || first === 'hotels') return segments.length === 3 && third === 'book';
  return false;
}

/**
 * A returnTo value that is safe to redirect to: a path on THIS site only (no open redirect). Anything else,
 * including `//evil.com`, `/\evil.com`, `https://...` and the login/register pages themselves, gives null.
 */
export function safeReturnTo(value: string | null | undefined): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2000) return null;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  // Control characters and backslashes can be read as other URLs by some browsers.
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null;
  const path = value.split(/[?#]/)[0];
  if (path === LOGIN_PATH || path === '/register') return null;
  return value;
}

/** /login?returnTo=<path>: where guests are sent from a protected page (ACC-10). */
export function loginUrl(returnTo?: string | null): string {
  const target = safeReturnTo(returnTo);
  return target && target !== '/' ? `${LOGIN_PATH}?returnTo=${encodeURIComponent(target)}` : LOGIN_PATH;
}

/** Where to go after login (Member 2): returnTo if it is safe, otherwise the role's home. */
export function homeAfterLogin(account: Pick<Account, 'role' | 'mustChangePassword'>, returnTo?: string | null): string {
  if (account.mustChangePassword) return CHANGE_PASSWORD_PATH;
  return safeReturnTo(returnTo) ?? roleHome(account.role);
}
