// Owner: Member 1. The logged-in user in SERVER components (SSR pages and layouts).
//
//   const user = await requireUser();                          // any logged-in role, else /login?returnTo=...
//   const admin = await requireRole('ADMIN');                  // else /forbidden
//   const { providerId } = await requireModerator('HOTEL');    // the ONE hotel this moderator manages
//   const maybeUser = await getCurrentUser();                  // null for guests, never redirects
//
// All of them call GET /api/auth/me once per request (React cache) with the request's cookies. Calling them
// makes the page dynamic (SSR). They are convenience: the backend still enforces every role and owner
// (ACC-10, ACC-11, GEN-13). Client components use useAuth() from auth-provider.tsx instead.
import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isApiError } from '../api/errors';
import { serverFetch } from '../api/server-fetch';
import type { Account, ProviderType, Role } from '../api/types';
import { AUTH_COOKIES } from './cookies';
import { CHANGE_PASSWORD_PATH, CURRENT_PATH_HEADER, FORBIDDEN_PATH, loginUrl } from './routes';

/** The current account, or null for a guest (or a session that has ended). */
export const getCurrentUser = cache(async (): Promise<Account | null> => {
  const store = await cookies();
  if (!AUTH_COOKIES.some((name) => store.has(name))) return null;
  try {
    return await serverFetch<Account>('/auth/me');
  } catch (error) {
    if (isApiError(error) && error.status === 401) return null;
    throw error; // backend down or unexpected: the page's error boundary shows it (GEN-16)
  }
});

/** The page being rendered (path + query), as set by proxy.ts. */
export async function currentPath(): Promise<string> {
  return (await headers()).get(CURRENT_PATH_HEADER) ?? '/';
}

/**
 * The logged-in account, or a redirect to /login?returnTo=<this page> (ACC-10). An account with a temporary
 * password is sent to the change-password page first (ACC-07a, ACC-08).
 */
export async function requireUser(): Promise<Account> {
  const user = await getCurrentUser();
  const path = await currentPath();
  if (!user) redirect(loginUrl(path));
  if (user.mustChangePassword && !path.startsWith(CHANGE_PASSWORD_PATH)) redirect(CHANGE_PASSWORD_PATH);
  return user;
}

/** The logged-in account if it has one of the roles; other roles go to /forbidden. */
export async function requireRole(...roles: Role[]): Promise<Account> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect(FORBIDDEN_PATH);
  return user;
}

/** A moderator of the given provider type and the id of the ONE airline or hotel they manage (ACC-13). */
export async function requireModerator(providerType: ProviderType): Promise<{ user: Account; providerId: string }> {
  const user = await requireRole(providerType === 'AIRLINE' ? 'AIRLINE_MODERATOR' : 'HOTEL_MODERATOR');
  const assignment = user.moderatorAssignment;
  if (!assignment || assignment.providerType !== providerType) redirect(FORBIDDEN_PATH);
  return { user, providerId: assignment.providerId };
}
