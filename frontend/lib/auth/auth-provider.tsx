'use client';
// Owner: Member 1. The logged-in user in CLIENT components:
//
//   const { user, status, signedIn, logout, refresh } = useAuth();
//   status: 'loading' (first check running) | 'authenticated' | 'guest'
//
// It asks GET /api/auth/me once on load (ACC-19: the login state comes only from the backend's httpOnly
// cookies; nothing is stored in the browser). The root layout mounts it, so every page can use useAuth().
// - Member 2's login page calls signedIn(account) with the login answer, then router.push(homeAfterLogin(...)).
// - Profile changes call refresh() to reload the account.
// - When apiClient reports that the session ended, the user becomes a guest and, on a private page, is sent
//   to /login?returnTo=<the page> (ACC-06, ACC-10). A temporary password sends them to /account/password.
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiClient, onAuthEvent } from '../api/api-client';
import type { Account } from '../api/types';
import { CHANGE_PASSWORD_PATH, isProtectedPath, loginUrl } from './routes';

export type AuthStatus = 'loading' | 'authenticated' | 'guest';

export interface AuthContextValue {
  status: AuthStatus;
  /** The account while authenticated, otherwise null. */
  user: Account | null;
  /** Call after a successful POST /api/auth/login with its answer. */
  signedIn(account: Account): void;
  /** Re-reads GET /api/auth/me (e.g. after a profile change). */
  refresh(): Promise<void>;
  /** POST /api/auth/logout, then back to the home page as a guest (ACC-06). */
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

type State = { status: 'loading'; user: null } | { status: 'guest'; user: null } | { status: 'authenticated'; user: Account };

/** GET /api/auth/me: authenticated, or a guest on 401 (and, for the header, also when the backend is down). */
async function loadAccount(): Promise<State> {
  try {
    const account = await apiClient.get<Account>('/auth/me', { auth: 'probe' });
    return { status: 'authenticated', user: account };
  } catch {
    return { status: 'guest', user: null };
  }
}

function currentLocation(): string {
  return `${window.location.pathname}${window.location.search}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>({ status: 'loading', user: null });

  const refresh = useCallback(async () => {
    setState(await loadAccount());
  }, []);

  useEffect(() => {
    // The first check of the session. A late answer after unmount is ignored.
    let active = true;
    void loadAccount().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  // ACC-08: an account with a temporary password must change it before anything else.
  useEffect(() => {
    if (state.status === 'authenticated' && state.user.mustChangePassword && !pathname.startsWith(CHANGE_PASSWORD_PATH)) {
      router.replace(CHANGE_PASSWORD_PATH);
    }
  }, [state, pathname, router]);

  useEffect(
    () =>
      onAuthEvent((event) => {
        if (event === 'password-change-required') {
          router.replace(CHANGE_PASSWORD_PATH);
          return;
        }
        setState({ status: 'guest', user: null });
        if (isProtectedPath(window.location.pathname)) router.replace(loginUrl(currentLocation()));
        else router.refresh();
      }),
    [router],
  );

  const signedIn = useCallback(
    (account: Account) => {
      setState({ status: 'authenticated', user: account });
      router.refresh(); // server components re-render with the new cookies
    },
    [router],
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      setState({ status: 'guest', user: null });
      router.push('/');
      router.refresh();
    }
  }, [router]);

  const value = useMemo<AuthContextValue>(
    () => ({ status: state.status, user: state.user, signedIn, refresh, logout }),
    [state, signedIn, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth() must be used inside <AuthProvider> (mounted by the root layout).');
  return value;
}
