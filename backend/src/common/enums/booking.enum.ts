// Owner: Member 1 (shared). The lifecycle is Member 6's payment contract
// (docs/contracts/booking-states.md), used by Members 4 and 6.

/** GEN-11, A-05: the only booking states. A hold is a PENDING_PAYMENT booking with expiresAt. */
export enum BookingStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

/** GEN-11: every allowed transition. Anything else must be rejected with 409. */
export const BOOKING_TRANSITIONS: Readonly<Record<BookingStatus, readonly BookingStatus[]>> = {
  [BookingStatus.PENDING_PAYMENT]: [BookingStatus.CONFIRMED, BookingStatus.EXPIRED],
  [BookingStatus.CONFIRMED]: [BookingStatus.COMPLETED, BookingStatus.CANCELLED],
  [BookingStatus.COMPLETED]: [],
  [BookingStatus.EXPIRED]: [],
  [BookingStatus.CANCELLED]: [],
};

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from].includes(to);
}

/** PAY-02 path parameter /api/bookings/:type/:id, and Payment/Refund records. */
export enum BookingType {
  FLIGHT = 'FLIGHT',
  HOTEL = 'HOTEL',
}

/** FLT-06, FLT-26, HTL-21, PAY-03: user cancellations use the tiers, provider ones refund 100%. */
export enum CancelledBy {
  USER = 'USER',
  PROVIDER = 'PROVIDER',
}

/** A-09: why a PENDING_PAYMENT booking became EXPIRED. */
export enum ExpiryReason {
  HOLD_TIMEOUT = 'HOLD_TIMEOUT',
  FLIGHT_CANCELLED = 'FLIGHT_CANCELLED',
}
