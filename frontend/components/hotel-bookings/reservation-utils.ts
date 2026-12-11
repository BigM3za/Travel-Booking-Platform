// Owner: Member 6. HTL-20, HTL-21, GEN-11, PAY-03: pure logic of "My hotel reservations" and the reservation
// details. No React, so it is unit-tested (tests/unit/hotel-bookings-reservations.test.ts). Every status,
// amount and refund comes from the backend; these helpers only choose words, tabs and links.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { BadgeTone } from '@/components/ui/badge';
import type { BookingPayment, BookingStatus, CancellationTier } from '@/components/checkout/checkout-utils';
import { formatMoney } from '@/lib/format/money';

export const RESERVATIONS_PATH = '/bookings/hotels';

export type ReservationTab = 'upcoming' | 'past' | 'cancelled' | 'expired';

export const RESERVATION_TABS: { tab: ReservationTab; label: string }[] = [
  { tab: 'upcoming', label: 'Upcoming' },
  { tab: 'past', label: 'Past' },
  { tab: 'cancelled', label: 'Cancelled' },
  { tab: 'expired', label: 'Expired holds' },
];

export const EMPTY_STATES: Record<ReservationTab, { title: string; description: string }> = {
  upcoming: { title: 'No upcoming stays', description: 'Reservations you hold or have paid for appear here.' },
  past: { title: 'No past stays yet', description: 'Stays move here after their check-out date.' },
  cancelled: { title: 'No cancelled reservations', description: 'Reservations you cancel appear here with their refund.' },
  expired: { title: 'No expired holds', description: 'Holds that ran out before payment appear here. Nothing was charged for them.' },
};

export function readReservationTab(value: string | string[] | undefined): ReservationTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return RESERVATION_TABS.some((t) => t.tab === raw) ? (raw as ReservationTab) : 'upcoming';
}

/** The backend list filter (HTL-20): a group, or the Expired status that groups leave out. */
export function reservationListQuery(tab: ReservationTab, page: number): { group?: string; status?: string; page: number } {
  return tab === 'expired' ? { status: 'EXPIRED', page } : { group: tab.toUpperCase(), page };
}

export function reservationTabHref(tab: ReservationTab): string {
  return tab === 'upcoming' ? RESERVATIONS_PATH : `${RESERVATIONS_PATH}?group=${tab}`;
}

export function reservationHref(id: string): string {
  return `${RESERVATIONS_PATH}/${id}`;
}

/** GEN-11 statuses in words, with a badge colour. */
export function statusBadge(status: BookingStatus): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'PENDING_PAYMENT':
      return { label: 'Awaiting payment', tone: 'warning' };
    case 'CONFIRMED':
      return { label: 'Confirmed', tone: 'success' };
    case 'COMPLETED':
      return { label: 'Completed', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'danger' };
    case 'EXPIRED':
      return { label: 'Expired', tone: 'neutral' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

/** A pending hold that hasn't run out can still be paid: link back to checkout. */
export function canContinuePayment(status: BookingStatus, expiresAt: string, now: number = Date.now()): boolean {
  return status === 'PENDING_PAYMENT' && Date.parse(expiresAt) > now;
}

/** HTL-21: only a Confirmed reservation can be cancelled; the backend also refuses on or after check-in. */
export function canCancel(status: BookingStatus): boolean {
  return status === 'CONFIRMED';
}

export function paymentText(payment: BookingPayment | null | undefined): { label: string; tone: BadgeTone } {
  if (!payment) return { label: 'No payment yet', tone: 'neutral' };
  if (payment.status === 'SUCCEEDED') return { label: `Paid ${formatMoney(payment.amount, payment.currency)}`, tone: 'success' };
  if (payment.status === 'FAILED') return { label: 'Last payment failed', tone: 'danger' };
  return { label: 'Payment processing', tone: 'warning' };
}

export interface BookingRefund {
  id: string;
  status: 'PENDING' | 'REFUNDED' | 'FAILED';
  amount: number;
  refundPercent: number;
  failureMessage?: string;
}

/** PAY-03: the refund status as shown on the details page. */
export function refundText(refund: BookingRefund | null | undefined, currency = PLATFORM_CURRENCY): { label: string; tone: BadgeTone } | null {
  if (!refund) return null;
  const amount = formatMoney(refund.amount, currency);
  if (refund.status === 'REFUNDED') return { label: `${amount} refunded`, tone: 'success' };
  if (refund.status === 'FAILED') return { label: `${amount} refund failed`, tone: 'danger' };
  return { label: `${amount} refund pending`, tone: 'warning' };
}

/** What POST /hotel-bookings/:id/cancel answers (A-600). */
export interface HotelCancelResponse {
  id?: string;
  status: BookingStatus;
  confirmationRequired: boolean;
  currency: string;
  cancellation: { daysBefore: number; refundPercent: number; refundAmount: number; refundId?: string };
}

export interface CancelQuote {
  daysBefore: number;
  refundPercent: number;
  refundAmount: number;
  currency: string;
}

export const PREVIEW_CANCEL_BODY = { confirm: false } as const;

export function quoteFromPreview(response: HotelCancelResponse): CancelQuote {
  return { ...response.cancellation, currency: response.currency };
}

/** The confirmation sends back the exact previewed amount and percent (A-600). */
export function confirmCancelBody(quote: CancelQuote) {
  return { confirm: true, expectedRefundAmount: quote.refundAmount, expectedRefundPercent: quote.refundPercent };
}

export function quoteText(quote: CancelQuote): string {
  const days = `${quote.daysBefore} day${quote.daysBefore === 1 ? '' : 's'} before check-in`;
  if (quote.refundAmount <= 0) return `You are cancelling ${days}. Under the hotel's policy you get no refund.`;
  return `You are cancelling ${days}. You get ${quote.refundPercent}% back: ${formatMoney(quote.refundAmount, quote.currency)}, refunded to your card.`;
}

/** The policy snapshot saved on the reservation, in the shape the policies card reads. */
export function policiesFromSnapshot(snapshot: { cancellationTiers?: CancellationTier[]; checkInTime?: string; checkOutTime?: string } | undefined) {
  return { cancellationTiers: snapshot?.cancellationTiers ?? [], checkInTime: snapshot?.checkInTime, checkOutTime: snapshot?.checkOutTime };
}

/** HTL-22: "2 adults, 1 child" for one room, from the backend's guest counts. */
export function guestsText(adults: number, childrenAges: number[]): string {
  const parts = [`${adults} adult${adults === 1 ? '' : 's'}`];
  if (childrenAges.length) parts.push(`${childrenAges.length} child${childrenAges.length === 1 ? '' : 'ren'} (age${childrenAges.length === 1 ? '' : 's'} ${childrenAges.join(', ')})`);
  return parts.join(', ');
}

export const MODERATOR_RESERVATIONS_PATH = '/hotel/reservations';
