// Owner: Member 1. Next.js 16 Proxy (formerly "middleware"): runs before every page request.
// 1. ACC-10: a guest opening a private page goes to /login?returnTo=<the page>. It only checks that a login
//    cookie is present; it never decodes it. The real checks happen in the backend (and in requireUser /
//    requireRole on the page), so this is convenience, not security (PDF 7.2, GEN-13).
// 2. The access cookie lives 15 minutes. If it is gone but the refresh cookie is still there, the proxy
//    refreshes the session once, server to server, before the page renders: server-rendered private pages keep
//    working, and the browser receives the rotated cookies with the page.
// 3. It tells server code which page is being rendered (header x-current-path), for returnTo links.
import { NextResponse, type NextRequest } from 'next/server';
import { resolveBackendUrl } from './lib/config/backend';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from './lib/auth/cookies';
import { decideProxyAction, hasFreshAccessCookie, replaceAuthCookies } from './lib/auth/proxy-logic';
import { CURRENT_PATH_HEADER, loginUrl } from './lib/auth/routes';

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const currentPath = `${pathname}${search}`;
  const action = decideProxyAction({
    pathname,
    hasAccessCookie: request.cookies.has(ACCESS_TOKEN_COOKIE),
    hasRefreshCookie: request.cookies.has(REFRESH_TOKEN_COOKIE),
    isPrefetch: request.headers.get('next-router-prefetch') === '1' || request.headers.get('purpose') === 'prefetch',
    method: request.method,
    hasNextActionHeader: request.headers.has('next-action'),
  });

  if (action.kind === 'login') {
    return NextResponse.redirect(new URL(loginUrl(currentPath), request.url));
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(CURRENT_PATH_HEADER, currentPath);

  let setCookies: string[] = [];
  if (action.kind === 'refresh') {
    setCookies = await refreshSession(request);
    if (hasFreshAccessCookie(setCookies)) {
      requestHeaders.set('cookie', replaceAuthCookies(request.headers.get('cookie'), setCookies));
    }
    // If the refresh failed, the page continues as before: a private page's requireUser() then sends the user
    // to /login?returnTo=..., and a public page simply renders for a guest.
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const header of setCookies) response.headers.append('set-cookie', header);
  return response;
}

/** POST /api/auth/refresh with the refresh cookie only. Returns the backend's Set-Cookie headers ([] on failure). */
async function refreshSession(request: NextRequest): Promise<string[]> {
  const refresh = request.cookies.get(REFRESH_TOKEN_COOKIE);
  if (!refresh) return [];
  try {
    const response = await fetch(`${resolveBackendUrl()}/api/auth/refresh`, {
      method: 'POST',
      headers: { cookie: `${REFRESH_TOKEN_COOKIE}=${refresh.value}`, accept: 'application/json' },
      cache: 'no-store',
    });
    return response.ok ? response.headers.getSetCookie() : [];
  } catch {
    return [];
  }
}

export const config = {
  // Every page, but not the forwarded API and images, Next.js internals or static files.
  matcher: ['/((?!api(?:/|$)|uploads(?:/|$)|_next/static|_next/image|favicon\\.ico|robots\\.txt|sitemap\\.xml).*)'],
};
