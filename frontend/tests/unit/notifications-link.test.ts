// Owner: Member 1. GEN-01: where a notification links to, and the bell's badge text.
import { expect, test } from '@playwright/test';
import { notificationHref, unreadBadge } from '../../components/notifications/notification-link';

test('links booking and flight notifications to their pages', () => {
  expect(notificationHref({ resourceType: 'FLIGHT_BOOKING', resourceId: 'b1' })).toBe('/bookings/flights/b1');
  expect(notificationHref({ resourceType: 'HOTEL_BOOKING', resourceId: 'h1' })).toBe('/bookings/hotels/h1');
  expect(notificationHref({ resourceType: 'FLIGHT', resourceId: 'f1' })).toBe('/flights/f1');
});

test('shows refunds, accounts and unknown types without a link', () => {
  expect(notificationHref({ resourceType: 'REFUND', resourceId: 'r1' })).toBeNull();
  expect(notificationHref({ resourceType: 'USER', resourceId: 'u1' })).toBeNull();
  expect(notificationHref({ resourceType: 'SOMETHING_NEW', resourceId: 'x' })).toBeNull();
  expect(notificationHref(undefined)).toBeNull();
  expect(notificationHref({ resourceType: 'FLIGHT_BOOKING', resourceId: '' })).toBeNull();
});

test('a malformed id cannot change the path', () => {
  expect(notificationHref({ resourceType: 'FLIGHT_BOOKING', resourceId: '../../admin' })).toBe('/bookings/flights/..%2F..%2Fadmin');
  expect(notificationHref({ resourceType: 'HOTEL_BOOKING', resourceId: 'a?b#c' })).toBe('/bookings/hotels/a%3Fb%23c');
});

test('the badge hides at zero and caps at 99+', () => {
  expect(unreadBadge(0)).toBeNull();
  expect(unreadBadge(-1)).toBeNull();
  expect(unreadBadge(Number.NaN)).toBeNull();
  expect(unreadBadge(1)).toBe('1');
  expect(unreadBadge(99)).toBe('99');
  expect(unreadBadge(100)).toBe('99+');
});
