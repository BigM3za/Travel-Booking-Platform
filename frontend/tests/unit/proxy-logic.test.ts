// ACC-10, ACC-19: what proxy.ts does with a request, judged only by which login cookies are present.
import { expect, test } from '@playwright/test';
import { decideProxyAction, hasFreshAccessCookie, parseSetCookie, replaceAuthCookies } from '../../lib/auth/proxy-logic';

const base = { hasAccessCookie: false, hasRefreshCookie: false, isPrefetch: false };

test('a guest on a private page is sent to login; on a public page nothing happens', () => {
  expect(decideProxyAction({ ...base, pathname: '/notifications' })).toEqual({ kind: 'login' });
  expect(decideProxyAction({ ...base, pathname: '/flights' })).toEqual({ kind: 'next' });
});

test('a server function call without login cookies is not redirected (A-69)', () => {
  expect(decideProxyAction({ ...base, pathname: '/account', isServerAction: true })).toEqual({ kind: 'next' });
  expect(decideProxyAction({ ...base, pathname: '/account', isServerAction: false })).toEqual({ kind: 'login' });
  expect(decideProxyAction({ ...base, pathname: '/account', hasRefreshCookie: true, isServerAction: true })).toEqual({ kind: 'refresh' });
});

test('a valid access cookie always continues', () => {
  expect(decideProxyAction({ ...base, pathname: '/admin', hasAccessCookie: true, hasRefreshCookie: true })).toEqual({ kind: 'next' });
});

test('only the refresh cookie left: refresh first, except for link prefetches', () => {
  expect(decideProxyAction({ ...base, pathname: '/bookings/flights', hasRefreshCookie: true })).toEqual({ kind: 'refresh' });
  expect(decideProxyAction({ ...base, pathname: '/', hasRefreshCookie: true })).toEqual({ kind: 'refresh' });
  expect(decideProxyAction({ ...base, pathname: '/bookings/flights', hasRefreshCookie: true, isPrefetch: true })).toEqual({ kind: 'next' });
});

test('Set-Cookie parsing and replacing the login cookies of the request', () => {
  const setCookies = [
    'access_token=new.access.jwt; Max-Age=900; Path=/; HttpOnly; SameSite=Lax',
    'refresh_token=new.refresh.jwt; Path=/; HttpOnly; SameSite=Lax',
  ];
  expect(parseSetCookie(setCookies[0])).toEqual({ name: 'access_token', value: 'new.access.jwt' });
  expect(parseSetCookie('garbage')).toBeNull();
  expect(hasFreshAccessCookie(setCookies)).toBe(true);
  expect(hasFreshAccessCookie(['access_token=; Max-Age=0'])).toBe(false);
  expect(replaceAuthCookies('theme=dark; refresh_token=old', setCookies)).toBe(
    'theme=dark; access_token=new.access.jwt; refresh_token=new.refresh.jwt',
  );
  expect(replaceAuthCookies(null, setCookies)).toBe('access_token=new.access.jwt; refresh_token=new.refresh.jwt');
});
