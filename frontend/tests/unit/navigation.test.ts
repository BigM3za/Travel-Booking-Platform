// GEN-14: each role's navigation links only to work-plan routes, and the right link is marked active.
import { expect, test } from '@playwright/test';
import { ROLES } from '../../lib/api/types';
import { isProtectedPath } from '../../lib/auth/routes';
import { GUEST_ACTIONS, accountNav, isActive, isStaffArea, mainNav } from '../../lib/navigation';

/** Every static route in the Milestone 2 work plan's route tables. */
const WORK_PLAN_ROUTES = new Set([
  '/', '/notifications', '/register', '/login', '/account', '/account/password',
  '/admin', '/admin/accounts', '/admin/moderators/new', '/admin/providers', '/admin/bookings', '/admin/audit-logs',
  '/admin/airlines', '/admin/hotels', '/admin/reports',
  '/flights', '/airline', '/airline/profile', '/airline/policies', '/airline/flights', '/airline/flights/new',
  '/bookings/flights', '/bookings/hotels',
  '/hotels', '/hotel', '/hotel/profile', '/hotel/policies', '/hotel/rooms', '/hotel/availability', '/hotel/reservations',
  '/itineraries', '/itineraries/new', '/explore', '/blog', '/blog/new', '/blog/mine',
]);

test('every link of every role is a work-plan route', () => {
  const links = [
    ...mainNav(null),
    ...GUEST_ACTIONS,
    ...ROLES.flatMap((role) => [...mainNav(role), ...accountNav(role)]),
  ];
  for (const link of links) expect(WORK_PLAN_ROUTES.has(link.href), link.href).toBe(true);
});

test('guests only see public pages', () => {
  for (const link of mainNav(null)) expect(isProtectedPath(link.href), link.href).toBe(false);
});

test('staff navigation stays inside the staff area of that role', () => {
  expect(mainNav('ADMIN').every((l) => l.href.startsWith('/admin'))).toBe(true);
  expect(mainNav('AIRLINE_MODERATOR').every((l) => l.href.startsWith('/airline'))).toBe(true);
  expect(mainNav('HOTEL_MODERATOR').every((l) => l.href === '/hotel' || l.href.startsWith('/hotel/'))).toBe(true);
  expect(accountNav('ADMIN').map((l) => l.href)).toEqual(['/account', '/account/password']);
  expect(accountNav('USER').map((l) => l.href)).toEqual(
    expect.arrayContaining(['/itineraries', '/bookings/flights', '/bookings/hotels', '/blog/mine', '/account']),
  );
  expect(mainNav('USER')).toEqual(mainNav(null));
});

test('active links: sections match their sub-pages, dashboards only themselves', () => {
  const dashboard = { href: '/admin', label: 'Dashboard', exact: true };
  const accounts = { href: '/admin/accounts', label: 'Accounts' };
  expect(isActive('/admin', dashboard)).toBe(true);
  expect(isActive('/admin/accounts', dashboard)).toBe(false);
  expect(isActive('/admin/accounts', accounts)).toBe(true);
  expect(isActive('/admin/accounts/42', accounts)).toBe(true);
  expect(isActive('/admin/accounts-old', accounts)).toBe(false);
  expect(isActive('/hotels', { href: '/hotel', label: 'Dashboard' })).toBe(false);
  expect(isActive('/flights', { href: '/', label: 'Home' })).toBe(false);
});

test('staff areas are /admin, /airline and /hotel, not /hotels', () => {
  expect(isStaffArea('/admin/accounts')).toBe(true);
  expect(isStaffArea('/airline')).toBe(true);
  expect(isStaffArea('/hotel/rooms')).toBe(true);
  expect(isStaffArea('/hotels/abc')).toBe(false);
  expect(isStaffArea('/')).toBe(false);
});
