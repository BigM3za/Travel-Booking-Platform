// FLT-23, FLT-26, PAY-03 (Member 4): /bookings/flights/[id] actions per status, payment and refund labels, the
// cancellation quote text and request bodies, and the 409 REFUND_QUOTE_CHANGED handling. Pure logic only. The
// sample is a GET /api/flight-bookings/:id body (with Mongo `_id`s) passed through the real normalizeIds.
import { expect, test } from '@playwright/test';
import {
  PREVIEW_CANCEL_BODY,
  cancelErrorOutcome,
  confirmCancelBody,
  confirmCancellation,
  type CancelPost,
  detailActions,
  eTicketHref,
  paymentStatusBadge,
  quoteFromPreview,
  quoteText,
  refundSummary,
} from '../../components/flight-bookings/booking-details-utils';
import type { BookingDetail } from '../../components/flight-bookings/booking-utils';
import { ApiError } from '../../lib/api/errors';
import { normalizeIds } from '../../lib/api/normalize';

const ID = '665f1c2a8b7e4f0012345682';
const OUT = '6b0b505cd55a3c4ae558135a';
const NOW = new Date('2030-06-01T12:00:00.000Z');

const confirmed = normalizeIds<BookingDetail>({
  _id: ID,
  reference: 'FB-7KQ2MX',
  status: 'CONFIRMED',
  tripType: 'ONE_WAY',
  segments: [
    {
      direction: 'OUTBOUND',
      flightId: OUT,
      flightNumber: 'SPX101',
      departureAirport: 'CAI',
      arrivalAirport: 'DXB',
      departureAt: '2030-06-10T06:00:00.000Z',
      arrivalAt: '2030-06-10T09:30:00.000Z',
      departureLocalTime: '2030-06-10T08:00',
      arrivalLocalTime: '2030-06-10T13:30',
      cabinClass: 'ECONOMY',
    },
  ],
  passengerCounts: { adults: 1, children: 0, infants: 0 },
  passengers: [{ type: 'ADULT', fullName: 'Sara Demo', dateOfBirth: '1998-04-15T00:00:00.000Z', extraBags: [] }],
  expiresAt: '2030-06-01T11:40:00.000Z',
  firstDepartureAt: '2030-06-10T06:00:00.000Z',
  pricing: { fareTotal: 420, baggageTotal: 0, total: 420, currency: 'USD' },
  payment: { _id: '665f1c2a8b7e4f0012345690', status: 'SUCCEEDED', amount: 420, currency: 'USD', succeededAt: '2030-06-01T11:35:00.000Z' },
  refund: null,
});

function kinds(booking: Parameters<typeof detailActions>[0], now = NOW) {
  return detailActions(booking, now).actions.map((action) => action.kind);
}

test.describe('actions per status', () => {
  test('the normalised sample uses id everywhere', () => {
    expect(confirmed.id).toBe(ID);
    expect(confirmed.payment?.id).toBe('665f1c2a8b7e4f0012345690');
    expect(JSON.stringify(confirmed)).not.toContain('"_id"');
  });

  test('CONFIRMED before departure: e-ticket and cancel', () => {
    const { actions, note } = detailActions(confirmed, NOW);
    expect(actions).toEqual([
      { kind: 'eticket', href: `/api/flight-bookings/${ID}/e-ticket`, label: 'Download e-ticket' },
      { kind: 'cancel', label: 'Cancel booking' },
    ]);
    expect(note).toBeUndefined();
  });

  test('CONFIRMED at or after departure: e-ticket only, with a note (the backend blocks cancellation)', () => {
    const departed = new Date('2030-06-10T06:00:00.000Z');
    expect(kinds(confirmed, departed)).toEqual(['eticket']);
    expect(detailActions(confirmed, departed).note).toMatch(/departed/);
    expect(kinds({ ...confirmed, firstDepartureAt: undefined })).toEqual(['eticket']);
  });

  test('COMPLETED gets the e-ticket only; CANCELLED and unknown statuses get nothing', () => {
    expect(kinds({ ...confirmed, status: 'COMPLETED' })).toEqual(['eticket']);
    expect(kinds({ ...confirmed, status: 'CANCELLED' })).toEqual([]);
    expect(kinds({ ...confirmed, status: 'SOMETHING_NEW' })).toEqual([]);
  });

  test('PENDING_PAYMENT with time left continues on the booking page', () => {
    const pending = { ...confirmed, status: 'PENDING_PAYMENT', expiresAt: '2030-06-01T12:05:00.000Z' };
    expect(detailActions(pending, NOW).actions).toEqual([
      { kind: 'continue', href: `/flights/${OUT}/book?bookingId=${ID}`, label: 'Continue booking' },
    ]);
  });

  test('a pending hold past expiresAt, or EXPIRED, offers nothing and says the hold expired', () => {
    for (const booking of [
      { ...confirmed, status: 'PENDING_PAYMENT', expiresAt: '2030-06-01T11:59:59.000Z' },
      { ...confirmed, status: 'PENDING_PAYMENT', expiresAt: NOW.toISOString() },
      { ...confirmed, status: 'EXPIRED' },
    ]) {
      const result = detailActions(booking, NOW);
      expect(result.actions).toEqual([]);
      expect(result.note).toMatch(/Hold expired/);
    }
  });

  test('the e-ticket link goes through the /api proxy', () => {
    expect(eTicketHref(ID)).toBe(`/api/flight-bookings/${ID}/e-ticket`);
  });
});

test.describe('payment and refund status (PAY-03)', () => {
  test('payment statuses', () => {
    expect(paymentStatusBadge('SUCCEEDED')).toEqual({ label: 'Paid', tone: 'success' });
    expect(paymentStatusBadge('PENDING')).toEqual({ label: 'Payment pending', tone: 'warning' });
    expect(paymentStatusBadge('FAILED')).toEqual({ label: 'Payment failed', tone: 'danger' });
    expect(paymentStatusBadge('CANCELLED')).toEqual({ label: 'Payment cancelled', tone: 'neutral' });
  });

  test('a refund record shows its status, amount and percent', () => {
    const refund = { id: 'r1', status: 'PENDING', amount: 315.5, refundPercent: 75 };
    expect(refundSummary({ status: 'CANCELLED', refund })).toMatchObject({ label: 'Refund pending', tone: 'warning', amount: 315.5, percent: 75 });
    expect(refundSummary({ status: 'CANCELLED', refund: { ...refund, status: 'REFUNDED' } })).toMatchObject({ label: 'Refunded', tone: 'success' });
    expect(refundSummary({ status: 'CANCELLED', refund: { ...refund, status: 'FAILED', failureMessage: 'Card expired' } })).toMatchObject({
      label: 'Refund failed',
      tone: 'danger',
      detail: 'Card expired',
    });
  });

  test('a cancelled booking without a refund record got no refund; an active booking shows no refund row', () => {
    expect(refundSummary({ status: 'CANCELLED', refund: null })).toMatchObject({ label: 'No refund', amount: null, percent: null });
    expect(refundSummary({ status: 'CONFIRMED', refund: null })).toBeNull();
    expect(refundSummary({ status: 'CONFIRMED' })).toBeNull();
  });
});

test.describe('cancellation quote (FLT-26)', () => {
  test('the preview asks with confirm=false', () => {
    expect(PREVIEW_CANCEL_BODY).toEqual({ confirm: false });
  });

  test('the confirm body echoes the previewed numbers exactly, including decimals and 0', () => {
    const preview = { bookingId: ID, status: 'CONFIRMED', confirmationRequired: true, refundPercent: 75, refundAmount: 315.5, currency: 'USD', daysBefore: 10 };
    const quote = quoteFromPreview(preview);
    expect(quote).toEqual({ refundPercent: 75, refundAmount: 315.5, currency: 'USD', daysBefore: 10 });
    expect(confirmCancelBody(quote)).toEqual({ confirm: true, expectedRefundAmount: 315.5, expectedRefundPercent: 75 });
    expect(confirmCancelBody({ refundPercent: 0, refundAmount: 0, currency: 'USD' })).toEqual({
      confirm: true,
      expectedRefundAmount: 0,
      expectedRefundPercent: 0,
    });
  });

  test('the dialog text for a refund, for no refund, and with singular or plural days', () => {
    expect(quoteText({ refundPercent: 75, refundAmount: 315.5, currency: 'USD', daysBefore: 10 })).toBe(
      "You will get a refund of $315.50 (75%) under the airline's cancellation policy, 10 days before departure.",
    );
    expect(quoteText({ refundPercent: 50, refundAmount: 210, currency: 'USD', daysBefore: 1 })).toContain('1 day before departure');
    expect(quoteText({ refundPercent: 0, refundAmount: 0, currency: 'USD', daysBefore: 0 })).toBe(
      "No refund under the airline's cancellation policy, 0 days before departure. The booking will still be cancelled and the seats released.",
    );
    expect(quoteText({ refundPercent: 100, refundAmount: 420, currency: 'USD' })).not.toContain('before departure');
  });

  test('409 REFUND_QUOTE_CHANGED means preview again; any other error is shown as is', () => {
    expect(cancelErrorOutcome(new ApiError(409, 'REFUND_QUOTE_CHANGED', 'The refund quote changed.'))).toBe('requote');
    expect(cancelErrorOutcome(new ApiError(409, 'BOOKING_NOT_CANCELLABLE', 'Only confirmed flight bookings can be cancelled.'))).toBe('show');
    expect(cancelErrorOutcome(new ApiError(409, 'CANCELLATION_AFTER_DEPARTURE', 'Departed.'))).toBe('show');
    expect(cancelErrorOutcome(new Error('network'))).toBe('show');
  });
});

test.describe('the confirm sequence with a fake POST /cancel (A-423)', () => {
  const quote = { refundPercent: 75, refundAmount: 315.5, currency: 'USD', daysBefore: 10 };
  const newQuote = { refundPercent: 50, refundAmount: 210, currency: 'USD', daysBefore: 6 };

  function fakePost(answers: (() => unknown)[]) {
    const calls: unknown[] = [];
    const post: CancelPost = async (body) => {
      calls.push(body);
      const next = answers.shift();
      if (!next) throw new Error('unexpected extra request');
      return next() as Awaited<ReturnType<CancelPost>>;
    };
    return { post, calls };
  }

  test('success: one confirm request with the exact previewed numbers', async () => {
    const { post, calls } = fakePost([() => ({ ...quote, status: 'CANCELLED' })]);
    expect(await confirmCancellation(post, quote)).toEqual({ ok: true });
    expect(calls).toEqual([{ confirm: true, expectedRefundAmount: 315.5, expectedRefundPercent: 75 }]);
  });

  test('409 REFUND_QUOTE_CHANGED: exactly one new preview, the new quote returned, never a second confirm', async () => {
    const changed = new ApiError(409, 'REFUND_QUOTE_CHANGED', 'The refund quote changed. Review the current amount and confirm again.');
    const { post, calls } = fakePost([
      () => {
        throw changed;
      },
      () => ({ ...newQuote, bookingId: ID, status: 'CONFIRMED', confirmationRequired: true }),
    ]);
    const result = await confirmCancellation(post, quote);
    expect(result).toEqual({ ok: false, error: changed, newQuote });
    expect(calls).toEqual([{ confirm: true, expectedRefundAmount: 315.5, expectedRefundPercent: 75 }, { confirm: false }]);
    expect(calls.filter((body) => (body as { confirm: boolean }).confirm)).toHaveLength(1);
  });

  test('other errors are returned as they are, with no new preview', async () => {
    const departed = new ApiError(409, 'CANCELLATION_AFTER_DEPARTURE', 'A flight booking cannot be cancelled after departure.');
    const { post, calls } = fakePost([
      () => {
        throw departed;
      },
    ]);
    expect(await confirmCancellation(post, quote)).toEqual({ ok: false, error: departed });
    expect(calls).toHaveLength(1);
  });

  test('if the new preview itself fails, its error is shown and nothing is confirmed', async () => {
    const changed = new ApiError(409, 'REFUND_QUOTE_CHANGED', 'The refund quote changed.');
    const notCancellable = new ApiError(409, 'BOOKING_NOT_CANCELLABLE', 'Only confirmed flight bookings can be cancelled.');
    const { post, calls } = fakePost([
      () => {
        throw changed;
      },
      () => {
        throw notCancellable;
      },
    ]);
    expect(await confirmCancellation(post, quote)).toEqual({ ok: false, error: notCancellable });
    expect(calls).toEqual([{ confirm: true, expectedRefundAmount: 315.5, expectedRefundPercent: 75 }, { confirm: false }]);
  });
});
