// Owner: Member 6. HTL-20, HTL-21, GEN-11, PAY-03: "My hotel reservations" and the details page's pure logic.
import { expect, test } from '@playwright/test';
import {
  canCancel,
  canContinuePayment,
  guestsText,
  confirmCancelBody,
  paymentText,
  quoteFromPreview,
  quoteText,
  readReservationTab,
  refundText,
  reservationListQuery,
  reservationTabHref,
  statusBadge,
} from '../../components/hotel-bookings/reservation-utils';

test('keeps the tab in the URL and asks the backend for the right group', () => {
  expect(readReservationTab(undefined)).toBe('upcoming');
  expect(readReservationTab('past')).toBe('past');
  expect(readReservationTab('nonsense')).toBe('upcoming');
  expect(reservationListQuery('upcoming', 1)).toEqual({ group: 'UPCOMING', page: 1 });
  expect(reservationListQuery('cancelled', 3)).toEqual({ group: 'CANCELLED', page: 3 });
  expect(reservationListQuery('expired', 2)).toEqual({ status: 'EXPIRED', page: 2 }); // groups leave Expired out
  expect(reservationTabHref('upcoming')).toBe('/bookings/hotels');
  expect(reservationTabHref('past')).toBe('/bookings/hotels?group=past');
});

test('names every booking status (GEN-11)', () => {
  expect(statusBadge('PENDING_PAYMENT')).toEqual({ label: 'Awaiting payment', tone: 'warning' });
  expect(statusBadge('CONFIRMED').label).toBe('Confirmed');
  expect(statusBadge('COMPLETED').label).toBe('Completed');
  expect(statusBadge('CANCELLED').tone).toBe('danger');
  expect(statusBadge('EXPIRED').label).toBe('Expired');
});

test('offers payment only for a live hold and cancellation only when Confirmed', () => {
  const now = Date.parse('2030-01-01T10:00:00Z');
  expect(canContinuePayment('PENDING_PAYMENT', '2030-01-01T10:05:00Z', now)).toBe(true);
  expect(canContinuePayment('PENDING_PAYMENT', '2030-01-01T09:55:00Z', now)).toBe(false);
  expect(canContinuePayment('CONFIRMED', '2030-01-01T10:05:00Z', now)).toBe(false);
  expect(canCancel('CONFIRMED')).toBe(true);
  expect(canCancel('PENDING_PAYMENT')).toBe(false);
  expect(canCancel('COMPLETED')).toBe(false);
});

test('shows the payment and refund status from the backend (PAY-03)', () => {
  expect(paymentText(null)).toEqual({ label: 'No payment yet', tone: 'neutral' });
  expect(paymentText({ id: 'p', status: 'SUCCEEDED', amount: 320, currency: 'EGP' })).toEqual({ label: expect.stringMatching(/^Paid EGP\s320\.00$/), tone: 'success' });
  expect(paymentText({ id: 'p', status: 'FAILED', amount: 320, currency: 'EGP' }).tone).toBe('danger');
  expect(paymentText({ id: 'p', status: 'PENDING', amount: 320, currency: 'EGP' }).label).toBe('Payment processing');
  expect(refundText(null)).toBeNull();
  expect(refundText({ id: 'r', status: 'PENDING', amount: 160, refundPercent: 50 })).toEqual({ label: expect.stringMatching(/^EGP\s160\.00 refund pending$/), tone: 'warning' });
  expect(refundText({ id: 'r', status: 'REFUNDED', amount: 160, refundPercent: 50 })?.label).toMatch(/^EGP\s160\.00 refunded$/);
  expect(refundText({ id: 'r', status: 'FAILED', amount: 160, refundPercent: 50 })?.tone).toBe('danger');
});

test('confirms a cancellation with exactly the previewed refund (A-600)', () => {
  const quote = quoteFromPreview({ status: 'CONFIRMED', confirmationRequired: true, currency: 'USD', cancellation: { daysBefore: 10, refundPercent: 50, refundAmount: 160 } });
  expect(confirmCancelBody(quote)).toEqual({ confirm: true, expectedRefundAmount: 160, expectedRefundPercent: 50 });
  expect(quoteText(quote)).toBe('You are cancelling 10 days before check-in. You get 50% back: $160.00, refunded to your card.');
  expect(quoteText({ ...quote, daysBefore: 1, refundPercent: 0, refundAmount: 0 })).toBe(
    "You are cancelling 1 day before check-in. Under the hotel's policy you get no refund.",
  );
});

test("describes each room's guests for the hotel moderator (HTL-22)", () => {
  expect(guestsText(2, [])).toBe('2 adults');
  expect(guestsText(1, [7])).toBe('1 adult, 1 child (age 7)');
  expect(guestsText(0, [4, 9])).toBe('0 adults, 2 children (ages 4, 9)');
});
