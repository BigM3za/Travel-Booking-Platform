// Owner: Member 6. PAY-01, PAY-02, PAY-04, HTL-17, FLT-23: pure checkout logic shared by the checkout page,
// the payment form and the result page. No React and no Next.js, so it is unit-tested on its own
// (tests/unit/checkout-utils.test.ts). The backend still decides every status, amount and rule.

export type CheckoutType = 'FLIGHT' | 'HOTEL';

export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';

/** The latest payment attempt as the booking details return it (PAY-03). */
export interface BookingPayment {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  succeededAt?: string | null;
}

export interface CancellationTier {
  daysBefore: number;
  refundPercent: number;
}

/** The fields checkout reads from GET /hotel-bookings/:id or GET /flight-bookings/:id. Both have them. */
export interface CheckoutBooking {
  id: string;
  status: BookingStatus;
  total: number;
  currency: string;
  expiresAt: string;
  reference?: string;
  payment?: BookingPayment | null;
  // Hotel only.
  hotelId?: string;
  hotelName?: string;
  checkIn?: string;
  checkOut?: string;
  nights?: number;
  rooms?: { roomName: string; adults: number; childrenAges: number[]; subtotal: number }[];
  // Flight only.
  segments?: { direction: string; flightId: string; flightNumber: string; departureAirport: string; arrivalAirport: string; departureAt: string; departureLocalTime?: string | null; cabinClass: string }[];
  passengerCount?: number;
}

/** GET /bookings/:type/:id/policies (PAY-02). The policy snapshot taken when the booking was held. */
export interface BookingPolicies {
  bookingType: CheckoutType;
  bookingId: string;
  policies: {
    cancellationTiers?: CancellationTier[];
    checkInTime?: string;
    checkOutTime?: string;
    baggagePolicy?: { extraBagPrice: number; maxExtraBags: number } | null;
  };
}

/** POST /payments and POST /payments/:id/retry (PAY-01). */
export interface PaymentAttempt {
  id: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  attempt: number;
  clientSecret?: string | null;
}

/** GET /payments/:id: used to show why an attempt failed. */
export interface PaymentDetails {
  id: string;
  status: PaymentStatus;
  attempt: number;
  failureMessage?: string;
}

/** The [type] segment: Member 4 links to /checkout/FLIGHT/:id. Lower case works too. */
export function parseCheckoutType(value: string | undefined): CheckoutType | null {
  const upper = value?.toUpperCase();
  return upper === 'FLIGHT' || upper === 'HOTEL' ? upper : null;
}

/** A Mongo ObjectId: anything else can't be a booking, so the page answers "not found" without asking. */
export function isBookingId(value: string | undefined): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
}

/** The backend path of the booking details (owner-only; another user's booking is a 404). */
export function bookingApiPath(type: CheckoutType, id: string): string {
  return type === 'HOTEL' ? `/hotel-bookings/${id}` : `/flight-bookings/${id}`;
}

export function checkoutHref(type: CheckoutType, id: string): string {
  return `/checkout/${type}/${id}`;
}

export function resultHref(type: CheckoutType, id: string): string {
  return `/checkout/${type}/${id}/result`;
}

/** Where the traveller sees the booking afterwards: Member 4's flight details or Member 6's reservation. */
export function bookingDetailsHref(type: CheckoutType, id: string): string {
  return type === 'HOTEL' ? `/bookings/hotels/${id}` : `/bookings/flights/${id}`;
}

/** Where to start again after a hold ran out. */
export function startAgainHref(type: CheckoutType, booking: Pick<CheckoutBooking, 'hotelId' | 'segments'>): string {
  if (type === 'HOTEL') return booking.hotelId ? `/hotels/${booking.hotelId}` : '/hotels';
  const flightId = booking.segments?.[0]?.flightId;
  return flightId ? `/flights/${flightId}` : '/flights';
}

export function secondsUntil(iso: string | undefined, now: number = Date.now()): number {
  const end = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(end) ? 0 : Math.max(0, Math.floor((end - now) / 1000));
}

/** 9:05 for 545 seconds. */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/**
 * What the checkout page shows for a booking:
 * - pay: an active hold with no payment yet (POST /payments);
 * - retry: an active hold whose latest attempt failed (POST /payments/:id/retry);
 * - processing: an attempt is with Stripe or already succeeded; only the webhook confirms, so wait on the result page;
 * - paid: Confirmed or Completed;
 * - expired: the hold ran out (the backend releases the seats or rooms);
 * - cancelled.
 */
export type CheckoutStep = 'pay' | 'retry' | 'processing' | 'paid' | 'expired' | 'cancelled';

export function checkoutStep(booking: Pick<CheckoutBooking, 'status' | 'expiresAt' | 'payment'>, now: number = Date.now()): CheckoutStep {
  switch (booking.status) {
    case 'CONFIRMED':
    case 'COMPLETED':
      return 'paid';
    case 'CANCELLED':
      return 'cancelled';
    case 'EXPIRED':
      return 'expired';
    case 'PENDING_PAYMENT':
      if (booking.payment && booking.payment.status !== 'FAILED') return 'processing';
      if (secondsUntil(booking.expiresAt, now) <= 0) return 'expired';
      return booking.payment?.status === 'FAILED' ? 'retry' : 'pay';
    default:
      return 'expired';
  }
}

/**
 * What the result page shows. It never decides a booking is paid by itself: only the booking's own status
 * (set by the signed Stripe webhook) makes it "confirmed".
 */
export type ResultState = 'confirmed' | 'waiting' | 'failed' | 'unpaid' | 'expired' | 'cancelled';

export function resultState(booking: Pick<CheckoutBooking, 'status' | 'expiresAt' | 'payment'>, now: number = Date.now()): ResultState {
  switch (booking.status) {
    case 'CONFIRMED':
    case 'COMPLETED':
      return 'confirmed';
    case 'CANCELLED':
      return 'cancelled';
    case 'EXPIRED':
      return 'expired';
    case 'PENDING_PAYMENT':
      if (booking.payment?.status === 'FAILED') return 'failed';
      // A succeeded or pending attempt is waiting for the webhook, even right at the hold's end: the backend
      // confirms it, or refunds a late success in full (A-42).
      if (booking.payment) return 'waiting';
      return secondsUntil(booking.expiresAt, now) <= 0 ? 'expired' : 'unpaid';
    default:
      return 'waiting';
  }
}

/** "2026-12-01T10:00" (the backend's airport-local wall time) → { date: "2026-12-01", time: "10:00" }. */
export function splitLocalTime(value: string | null | undefined): { date: string; time: string } | null {
  const match = value ? /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value) : null;
  return match ? { date: match[1], time: match[2] } : null;
}

/** How often the result page re-reads the booking, and for how long, while it waits for the webhook. */
export const RESULT_POLL_MS = 2000;
export const RESULT_POLL_LIMIT = 45;

/**
 * Plain-English cancellation tiers, most generous first. A tier applies when the traveller cancels at least
 * `daysBefore` days before departure or check-in; anything later refunds nothing (HTL-10, FLT-09).
 */
export function describeTiers(tiers: CancellationTier[] | undefined, event: 'departure' | 'check-in'): string[] {
  const sorted = [...(tiers ?? [])].sort((a, b) => b.daysBefore - a.daysBefore);
  if (sorted.length === 0) return ['No refund if you cancel.'];
  const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
  const lines = sorted.map((tier, i) => {
    let when = `${days(tier.daysBefore)} or more before ${event}`;
    if (tier.daysBefore === 0) when = i === 0 ? `any time before ${event}` : `less than ${days(sorted[i - 1].daysBefore)} before ${event}`;
    return `Cancel ${when}: ${tier.refundPercent}% refund.`;
  });
  const smallest = sorted[sorted.length - 1].daysBefore;
  if (smallest > 0) lines.push(`Cancel less than ${days(smallest)} before ${event}: no refund.`);
  return lines;
}
