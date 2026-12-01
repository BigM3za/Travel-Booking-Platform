// Owner: Member 4. FLT-23, FLT-26, PAY-03: pure logic for /bookings/flights/[id] (no React, no Next.js),
// unit-tested. Which actions a booking offers, how payment and refund statuses read, and the two-step
// cancellation (preview with confirm=false, then confirm with the exact previewed refund).
import { isApiError } from '../../lib/api/errors';
import { formatMoney } from '../../lib/format/money';
import { continueBookingHref, type BookingDetail } from './booking-utils';
import { outboundSegment, type BadgeTone } from './booking-list-utils';

export type DetailAction =
  | { kind: 'continue'; href: string; label: string }
  | { kind: 'eticket'; href: string; label: string }
  | { kind: 'cancel'; label: string };

export interface DetailActions {
  actions: DetailAction[];
  /** Why nothing (or less) can be done, shown under the actions. */
  note?: string;
}

/** The e-ticket PDF (FLT-23), served by the backend through the /api proxy with the session cookie. */
export function eTicketHref(bookingId: string): string {
  return `/api/flight-bookings/${encodeURIComponent(bookingId)}/e-ticket`;
}

/**
 * What the details page offers (A-424). Same rules as the backend:
 * - PENDING_PAYMENT with time left on the hold: continue on the booking page.
 * - PENDING_PAYMENT past expiresAt, or EXPIRED: nothing ("Hold expired").
 * - CONFIRMED: e-ticket, plus cancel until the first departure.
 * - COMPLETED: e-ticket. CANCELLED or anything else: nothing.
 */
export function detailActions(
  booking: Pick<BookingDetail, 'id' | 'status' | 'segments' | 'expiresAt' | 'firstDepartureAt'>,
  now: Date = new Date(),
): DetailActions {
  const eticket: DetailAction = { kind: 'eticket', href: eTicketHref(booking.id), label: 'Download e-ticket' };
  switch (booking.status) {
    case 'PENDING_PAYMENT': {
      const outbound = outboundSegment(booking.segments);
      if (!(Date.parse(booking.expiresAt) > now.getTime())) {
        return { actions: [], note: 'Hold expired: the seats were released. Search again to book this trip.' };
      }
      if (!outbound) return { actions: [] };
      return { actions: [{ kind: 'continue', href: continueBookingHref(booking.id, outbound.flightId), label: 'Continue booking' }] };
    }
    case 'EXPIRED':
      return { actions: [], note: 'Hold expired: the seats were released. Search again to book this trip.' };
    case 'CONFIRMED': {
      const departs = booking.firstDepartureAt ? Date.parse(booking.firstDepartureAt) : Number.NaN;
      if (departs > now.getTime()) return { actions: [eticket, { kind: 'cancel', label: 'Cancel booking' }] };
      return { actions: [eticket], note: 'The flight has departed, so this booking can no longer be cancelled.' };
    }
    case 'COMPLETED':
      return { actions: [eticket] };
    default:
      return { actions: [] };
  }
}

export function paymentStatusBadge(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'SUCCEEDED':
      return { label: 'Paid', tone: 'success' };
    case 'PENDING':
      return { label: 'Payment pending', tone: 'warning' };
    case 'FAILED':
      return { label: 'Payment failed', tone: 'danger' };
    case 'CANCELLED':
      return { label: 'Payment cancelled', tone: 'neutral' };
    default:
      return { label: status || 'Unknown', tone: 'neutral' };
  }
}

export interface RefundSummary {
  label: string;
  tone: BadgeTone;
  /** Null when there is no refund record. */
  amount: number | null;
  percent: number | null;
  detail?: string;
}

/**
 * PAY-03 refund status on the details page. A refund record shows its status, amount and percent. A cancelled
 * booking without one got no refund: the backend creates no record for a 0 refund (A-424). Otherwise nothing.
 */
export function refundSummary(booking: Pick<BookingDetail, 'status' | 'refund'>): RefundSummary | null {
  const refund = booking.refund;
  if (refund) {
    const base = { amount: refund.amount, percent: refund.refundPercent };
    switch (refund.status) {
      case 'REFUNDED':
        return { ...base, label: 'Refunded', tone: 'success' };
      case 'PENDING':
        return { ...base, label: 'Refund pending', tone: 'warning', detail: 'The refund is on its way to your card.' };
      case 'FAILED':
        return { ...base, label: 'Refund failed', tone: 'danger', detail: refund.failureMessage || 'Contact support about this refund.' };
      default:
        return { ...base, label: refund.status || 'Refund', tone: 'neutral' };
    }
  }
  if (booking.status === 'CANCELLED') {
    return { label: 'No refund', tone: 'neutral', amount: null, percent: null, detail: 'No refund was due under the cancellation policy.' };
  }
  return null;
}

/** The refund quote from POST /cancel with confirm=false (FlightBookingCancellationResponseDto). */
export interface CancelQuote {
  refundPercent: number;
  refundAmount: number;
  currency: string;
  daysBefore?: number;
}

export const PREVIEW_CANCEL_BODY = { confirm: false } as const;

export function quoteFromPreview(response: { refundPercent: number; refundAmount: number; currency: string; daysBefore?: number }): CancelQuote {
  return {
    refundPercent: response.refundPercent,
    refundAmount: response.refundAmount,
    currency: response.currency,
    ...(response.daysBefore !== undefined ? { daysBefore: response.daysBefore } : {}),
  };
}

/**
 * The confirm request. It echoes the previewed numbers exactly (the backend compares with !==), straight from
 * the preview response, never parsed back from formatted text; 0 is sent as 0.
 */
export function confirmCancelBody(quote: CancelQuote) {
  return { confirm: true as const, expectedRefundAmount: quote.refundAmount, expectedRefundPercent: quote.refundPercent };
}

/** The dialog text for a quote (FLT-26: the user sees the refund before confirming). */
export function quoteText(quote: CancelQuote): string {
  const days =
    quote.daysBefore === undefined ? '' : `, ${quote.daysBefore} day${quote.daysBefore === 1 ? '' : 's'} before departure`;
  if (quote.refundAmount > 0) {
    return `You will get a refund of ${formatMoney(quote.refundAmount, quote.currency)} (${quote.refundPercent}%) under the airline's cancellation policy${days}.`;
  }
  return `No refund under the airline's cancellation policy${days}. The booking will still be cancelled and the seats released.`;
}

/**
 * What to do when the confirm request fails (A-423). REFUND_QUOTE_CHANGED: the 409 body has no quote (the
 * global error filter keeps only code, message and details), so preview again, show the new quote and keep the
 * dialog open; never cancel without another click. Anything else: show the error.
 */
export function cancelErrorOutcome(error: unknown): 'requote' | 'show' {
  return isApiError(error) && error.code === 'REFUND_QUOTE_CHANGED' ? 'requote' : 'show';
}

export interface CancelPreviewResponse {
  refundPercent: number;
  refundAmount: number;
  currency: string;
  daysBefore?: number;
}

/** POST /api/flight-bookings/:id/cancel with a body (injected, so the sequence is unit-testable). */
export type CancelPost = (body: typeof PREVIEW_CANCEL_BODY | ReturnType<typeof confirmCancelBody>) => Promise<CancelPreviewResponse>;

export type ConfirmCancellationResult = { ok: true } | { ok: false; error: unknown; newQuote?: CancelQuote };

/**
 * The confirm step (A-423): send confirm=true with the previewed numbers once. On 409 REFUND_QUOTE_CHANGED,
 * preview again (confirm=false) and return the new quote with the original error, so the dialog stays open
 * and the user must confirm again. It never sends a second confirm=true by itself.
 */
export async function confirmCancellation(post: CancelPost, quote: CancelQuote): Promise<ConfirmCancellationResult> {
  try {
    await post(confirmCancelBody(quote));
    return { ok: true };
  } catch (error) {
    if (cancelErrorOutcome(error) !== 'requote') return { ok: false, error };
    try {
      return { ok: false, error, newQuote: quoteFromPreview(await post(PREVIEW_CANCEL_BODY)) };
    } catch (previewError) {
      return { ok: false, error: previewError };
    }
  }
}
