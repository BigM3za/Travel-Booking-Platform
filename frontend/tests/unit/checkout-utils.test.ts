// Owner: Member 6. PAY-01, PAY-02, HTL-17, FLT-23: the checkout's pure logic.
import { expect, test } from '@playwright/test';
import {
  bookingApiPath,
  bookingDetailsHref,
  checkoutStep,
  describeTiers,
  formatCountdown,
  isBookingId,
  parseCheckoutType,
  resultState,
  secondsUntil,
  splitLocalTime,
  startAgainHref,
  type CheckoutBooking,
} from '../../components/checkout/checkout-utils';
import { isTestPublishableKey } from '../../components/checkout/stripe-js';

const NOW = Date.parse('2030-01-01T10:00:00Z');
const LATER = '2030-01-01T10:05:00.000Z';
const EARLIER = '2030-01-01T09:55:00.000Z';
const ID = '665f1c2a8b7e4f0012345678';

function booking(overrides: Partial<CheckoutBooking>): Pick<CheckoutBooking, 'status' | 'expiresAt' | 'payment'> {
  return { status: 'PENDING_PAYMENT', expiresAt: LATER, payment: null, ...overrides };
}
const payment = (status: 'PENDING' | 'SUCCEEDED' | 'FAILED') => ({ id: 'p1', status, amount: 100, currency: 'USD' });

test('reads the booking type from the URL in either case, and refuses anything else', () => {
  expect(parseCheckoutType('FLIGHT')).toBe('FLIGHT');
  expect(parseCheckoutType('hotel')).toBe('HOTEL');
  expect(parseCheckoutType('car')).toBeNull();
  expect(parseCheckoutType(undefined)).toBeNull();
  expect(isBookingId(ID)).toBe(true);
  expect(isBookingId('abc')).toBe(false);
});

test('points each booking type at its own backend route and details page', () => {
  expect(bookingApiPath('HOTEL', ID)).toBe(`/hotel-bookings/${ID}`);
  expect(bookingApiPath('FLIGHT', ID)).toBe(`/flight-bookings/${ID}`);
  expect(bookingDetailsHref('HOTEL', ID)).toBe(`/bookings/hotels/${ID}`);
  expect(bookingDetailsHref('FLIGHT', ID)).toBe(`/bookings/flights/${ID}`);
  expect(startAgainHref('HOTEL', { hotelId: 'h1' })).toBe('/hotels/h1');
  expect(startAgainHref('FLIGHT', { segments: [{ flightId: 'f1' } as never] })).toBe('/flights/f1');
  expect(startAgainHref('FLIGHT', {})).toBe('/flights');
});

test('chooses the checkout step from the booking and its latest payment', () => {
  expect(checkoutStep(booking({}), NOW)).toBe('pay');
  expect(checkoutStep(booking({ payment: payment('FAILED') }), NOW)).toBe('retry');
  expect(checkoutStep(booking({ payment: payment('PENDING') }), NOW)).toBe('processing');
  expect(checkoutStep(booking({ payment: payment('SUCCEEDED') }), NOW)).toBe('processing'); // waits for the webhook
  expect(checkoutStep(booking({ expiresAt: EARLIER }), NOW)).toBe('expired');
  expect(checkoutStep(booking({ expiresAt: EARLIER, payment: payment('FAILED') }), NOW)).toBe('expired');
  expect(checkoutStep(booking({ status: 'CONFIRMED' }), NOW)).toBe('paid');
  expect(checkoutStep(booking({ status: 'COMPLETED' }), NOW)).toBe('paid');
  expect(checkoutStep(booking({ status: 'EXPIRED' }), NOW)).toBe('expired');
  expect(checkoutStep(booking({ status: 'CANCELLED' }), NOW)).toBe('cancelled');
});

test('only the backend status confirms a booking on the result page', () => {
  // A succeeded attempt is still "waiting" until the webhook makes the booking Confirmed.
  expect(resultState(booking({ payment: payment('SUCCEEDED') }), NOW)).toBe('waiting');
  expect(resultState(booking({ payment: payment('SUCCEEDED'), expiresAt: EARLIER }), NOW)).toBe('waiting');
  expect(resultState(booking({ payment: payment('PENDING') }), NOW)).toBe('waiting');
  expect(resultState(booking({ status: 'CONFIRMED', payment: payment('SUCCEEDED') }), NOW)).toBe('confirmed');
  expect(resultState(booking({ payment: payment('FAILED') }), NOW)).toBe('failed');
  expect(resultState(booking({}), NOW)).toBe('unpaid');
  expect(resultState(booking({ expiresAt: EARLIER }), NOW)).toBe('expired');
  expect(resultState(booking({ status: 'EXPIRED' }), NOW)).toBe('expired');
  expect(resultState(booking({ status: 'CANCELLED' }), NOW)).toBe('cancelled');
});

test('counts down the hold', () => {
  expect(secondsUntil(LATER, NOW)).toBe(300);
  expect(secondsUntil(EARLIER, NOW)).toBe(0);
  expect(secondsUntil(undefined, NOW)).toBe(0);
  expect(formatCountdown(545)).toBe('9:05');
  expect(formatCountdown(0)).toBe('0:00');
});

test('describes cancellation tiers in plain English, most generous first', () => {
  expect(describeTiers([{ daysBefore: 3, refundPercent: 50 }, { daysBefore: 7, refundPercent: 100 }], 'check-in')).toEqual([
    'Cancel 7 days or more before check-in: 100% refund.',
    'Cancel 3 days or more before check-in: 50% refund.',
    'Cancel less than 3 days before check-in: no refund.',
  ]);
  expect(describeTiers([{ daysBefore: 7, refundPercent: 100 }, { daysBefore: 0, refundPercent: 20 }], 'departure')).toEqual([
    'Cancel 7 days or more before departure: 100% refund.',
    'Cancel less than 7 days before departure: 20% refund.',
  ]);
  expect(describeTiers([{ daysBefore: 0, refundPercent: 100 }], 'check-in')).toEqual(['Cancel any time before check-in: 100% refund.']);
  expect(describeTiers([], 'departure')).toEqual(['No refund if you cancel.']);
});

test('splits the airport-local departure time and accepts only Stripe test publishable keys', () => {
  expect(splitLocalTime('2030-06-10T08:05')).toEqual({ date: '2030-06-10', time: '08:05' });
  expect(splitLocalTime(null)).toBeNull();
  expect(isTestPublishableKey('pk_test_abc123')).toBe(true);
  expect(isTestPublishableKey('pk_live_abc123')).toBe(false);
  expect(isTestPublishableKey('sk_test_abc123')).toBe(false);
  expect(isTestPublishableKey(undefined)).toBe(false);
});
