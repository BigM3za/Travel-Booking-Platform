# Contract: booking states and the payment interface

| | |
|---|---|
| **Status** | Draft by Member 1 (2026-10-30). To be confirmed by **Member 6 (owner)** with **Member 4** by Fri 6 Nov. Member 6 then moves the interface into code under `common/` (work plan, Member 6 item 1). |
| **Requirements** | GEN-11, FLT-22, FLT-23, FLT-26, HTL-17, HTL-18, HTL-21, HTL-23, PAY-01, PAY-02, PAY-03, PAY-04, A-05, A-08, A-09, A-35, A-36 |
| **Code** | `BookingStatus`, `BOOKING_TRANSITIONS` and `canTransition()` in `backend/src/common/enums/booking.enum.ts` |

## 1. States (GEN-11, A-05)
Flight bookings and hotel reservations use the same five states:

| State | Meaning | Holds inventory? |
|---|---|---|
| `PENDING_PAYMENT` | Created by the hold and valid until `expiresAt` (10 minutes). There's no separate "held" state. | yes (seatsHeld / HELD nights) |
| `CONFIRMED` | Payment verified by the Stripe webhook | yes (seatsBooked / BOOKED nights) |
| `COMPLETED` | The trip or stay is over (A-08) | yes, as history |
| `EXPIRED` | The hold timed out or the flight was cancelled (`expiryReason`) | no, released |
| `CANCELLED` | Cancelled by the user or the provider (`cancellation`) | no, released |

## 2. Transitions (anything else gets 409 Conflict)
| From → To | Trigger | Who | Side effects |
|---|---|---|---|
| PENDING_PAYMENT → CONFIRMED | `payment_intent.succeeded` webhook (signature verified) | Member 6 calls `adapter.markPaid` | Inventory held → booked; set the unique `reference` and `confirmedAt`; notify BOOKING_CONFIRMED |
| PENDING_PAYMENT → EXPIRED | `expiresAt` passed (job or access check), or the flight was cancelled (A-09) | Members 4 and 6 | Release inventory; cancel the open PaymentIntent; `expiryReason` |
| CONFIRMED → CANCELLED | The user cancels before departure or check-in (FLT-26, HTL-21), or the airline cancels the flight (FLT-06) | Members 4 and 6 (Member 3 for FLT-06) | Release inventory; `cancellation` with the refund from the snapshot tiers (100% for provider cancellations); Refund via Member 6 if > 0; notify |
| CONFIRMED → COMPLETED | The last segment arrived (flights), or the check-out date passed (hotels, hotel city time) | Members 4 and 6 (scheduled job and an access check) | `completedAt`; unlocks the hotel review (HTL-23) |

**Every transition is a conditional update on the current state**, so that two concurrent callers (the webhook and the expiry job, for example) can't both win:
```ts
const updated = await model.findOneAndUpdate(
  { _id: id, status: BookingStatus.PENDING_PAYMENT },
  { $set: { status: BookingStatus.CONFIRMED, confirmedAt: now, reference } },
  { returnDocument: 'after', session },
);
if (!updated) throw new ConflictException('Booking is no longer pending payment');
```
**Race between the webhook and expiry:** if a payment succeeds after the hold expired (the booking is already EXPIRED), Member 6 refunds that payment in full and notifies the user. The booking is never confirmed without its inventory.

## 3. The flow (all of it doable from Swagger)
1. **Hold:**
   - Flights: `POST /api/flight-bookings/hold` (Member 4), then `POST /api/flight-bookings` for passengers and bags (A-20).
   - Hotels: `POST /api/hotel-bookings` holds all rooms (Member 6).
   - Either way the result is a PENDING_PAYMENT booking with `expiresAt` set and `policySnapshot` copied.
2. **Policies:** `GET /api/bookings/:type/:id/policies`, then `POST /api/bookings/:type/:id/accept-policies`. This stores `policyAcceptance = { acceptedAt, policySnapshot }` (PAY-02).
3. **Pay:** `POST /api/payments { bookingType, bookingId, paymentMethodId: "pm_card_visa" }`.
   - Refused if the booking isn't PENDING_PAYMENT, the hold has expired, or the policies aren't accepted.
   - The server takes the amount from `adapter.getPayableAmount()`, never from the client.
   - It creates and confirms a PaymentIntent in the platform currency, EGP (PAY-04, A-67).
   - `pm_card_chargeDeclined` demonstrates the failure path.
4. **Webhook:** `POST /api/payments/webhook`. The signature is verified on the raw body, and duplicates are skipped through `webhook_events`.
   - On success: `adapter.markPaid`.
   - On failure: `adapter.markPaymentFailed`. The booking stays PENDING_PAYMENT, and retry is allowed until `expiresAt`.
5. **Retry:** `POST /api/payments/:id/retry` creates a new Payment attempt while the hold is valid.
6. **Cancel:**
   - Flights: `POST /api/flight-bookings/:id/cancel` (Member 4).
   - Hotels: `POST /api/hotel-bookings/:id/cancel` (Member 6).
   - Either way: `adapter.computeRefund` (from `policySnapshot`), then `releaseInventory`, then `RefundsService.refund(...)` (Member 6) if the amount is above 0.

## 4. The payment adapter (Members 4 and 6 each implement it for their booking type)
```ts
// Proposed: backend/src/common/payments/booking-payment-adapter.ts (Member 6 adds it in the contract PR)
export interface BookingPaymentAdapter {
  readonly bookingType: BookingType; // FLIGHT or HOTEL

  /** Throws 404 if the booking doesn't exist or isn't the user's (ACC-11). */
  getForUser(bookingId: string, userId: string): Promise<{ status: BookingStatus; expiresAt: Date; policyAccepted: boolean }>;

  /** Server-side amount in EGP (PAY-04, A-67); never from the client. */
  getPayableAmount(bookingId: string): Promise<number>;

  /** PAY-02. Flights: cancellation tiers and baggage policy. Hotels: cancellation tiers and check-in/out times. */
  getPolicies(bookingId: string): Promise<Record<string, unknown>>;

  /** PENDING_PAYMENT → CONFIRMED; inventory held → booked; reference; notification. Must be idempotent. */
  markPaid(bookingId: string, paymentId: string, session: ClientSession): Promise<void>;

  /** Records the failure; the booking stays PENDING_PAYMENT until expiry (PAY-01). */
  markPaymentFailed(bookingId: string, reason: string): Promise<void>;

  /** Gives back held or booked inventory. Called on expiry and cancellation. Idempotent. */
  releaseInventory(bookingId: string, session: ClientSession): Promise<void>;

  /** Refund from the booking's own policySnapshot (A-22, A-35). Provider cancellations get 100%. */
  computeRefund(bookingId: string, cancelledBy: CancelledBy, now: Date): Promise<{ refundPercent: number; refundAmount: number; daysBefore?: number }>;
}
```
Member 6's `PaymentsService` holds both adapters in a map keyed by `BookingType` and dispatches on `:type` in `/api/bookings/:type/:id/...`.

## 5. References
Generated at confirmation and unique (partial unique index). Proposed format: `FB-` or `HB-` followed by 6 uppercase letters and digits (for example `FB-7KQ2MX`). On a duplicate-key error, generate a new one and retry.

## 6. To confirm
- [ ] Member 6: state names (fixed by GEN-11), the adapter method names and signatures, the reference format, and the webhook-after-expiry handling
- [ ] Member 4: the flight adapter, and who owns the flight expiry and completion jobs (proposed: Member 4)
