// ACC-10: which pages need a login, the role homes, and safe returnTo values (no open redirect).
import { expect, test } from '@playwright/test';
import { homeAfterLogin, isProtectedPath, loginUrl, roleHome, safeReturnTo } from '../../lib/auth/routes';

test('private pages from the work plan need a login', () => {
  for (const path of [
    '/account',
    '/account/password',
    '/admin',
    '/admin/accounts',
    '/airline/flights/123',
    '/hotel',
    '/hotel/rooms/5',
    '/bookings/flights',
    '/bookings/hotels/9',
    '/checkout/flight/1',
    '/checkout/hotel/1/result',
    '/itineraries',
    '/itineraries/new',
    '/itineraries/7/edit',
    '/notifications',
    '/blog/new',
    '/blog/mine',
    '/blog/42/edit',
    '/flights/9/book',
    '/hotels/9/book',
  ]) {
    expect(isProtectedPath(path), path).toBe(true);
  }
});

test('public pages stay public', () => {
  for (const path of [
    '/',
    '/login',
    '/register',
    '/forbidden',
    '/flights',
    '/flights/9',
    '/hotels',
    '/hotels/9',
    '/explore',
    '/explore/3',
    '/blog',
    '/blog/42',
    '/blog/tags/egypt',
    '/authors/5',
    '/hotelsx',
  ]) {
    expect(isProtectedPath(path), path).toBe(false);
  }
});

test('each role has its home page', () => {
  expect(roleHome('USER')).toBe('/');
  expect(roleHome('ADMIN')).toBe('/admin');
  expect(roleHome('AIRLINE_MODERATOR')).toBe('/airline');
  expect(roleHome('HOTEL_MODERATOR')).toBe('/hotel');
});

test('returnTo only accepts a path on this site', () => {
  expect(safeReturnTo('/bookings/flights?page=2')).toBe('/bookings/flights?page=2');
  for (const bad of ['', 'https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)', 'bookings', '/login', '/login?returnTo=/x', '/register', '/a\nb', null, undefined]) {
    expect(safeReturnTo(bad), String(bad)).toBeNull();
  }
});

test('loginUrl and homeAfterLogin', () => {
  expect(loginUrl('/notifications')).toBe('/login?returnTo=%2Fnotifications');
  expect(loginUrl('/')).toBe('/login');
  expect(loginUrl('https://evil.test')).toBe('/login');
  expect(homeAfterLogin({ role: 'ADMIN', mustChangePassword: false }, '/admin/accounts')).toBe('/admin/accounts');
  expect(homeAfterLogin({ role: 'HOTEL_MODERATOR', mustChangePassword: false }, '//evil.test')).toBe('/hotel');
  expect(homeAfterLogin({ role: 'USER', mustChangePassword: true }, '/bookings/flights')).toBe('/account/password');
});
