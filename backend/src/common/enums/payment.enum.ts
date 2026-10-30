// Owner: Member 1 (shared). Used by Member 6.

/** PAY-01: our view of one Stripe PaymentIntent attempt. Only SUCCEEDED (from the webhook) confirms a booking. */
export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

/** PAY-03: refund statuses shown on the booking details. */
export enum RefundStatus {
  PENDING = 'PENDING',
  REFUNDED = 'REFUNDED',
  FAILED = 'FAILED',
}
