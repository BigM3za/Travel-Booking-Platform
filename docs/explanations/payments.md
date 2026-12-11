# Payments and refunds (Member 6)

## How the module works

Before payment, the owner can view the booking's stored policy snapshot at `GET /api/bookings/:type/:id/policies` and accept it at `POST /api/bookings/:type/:id/accept-policies`. Acceptance stores a timestamp and another copy of the policy snapshot on the booking.

`POST /api/payments` creates a Stripe test PaymentIntent from the server's booking amount in EGP (A-67). The client supplies a Stripe test PaymentMethod ID, never an amount or card details. Retries create a new payment-attempt record. `GET /api/payments/:id` returns the signed-in user's payment attempt.

`POST /api/payments/webhook` is excluded from cookie authentication and instead verifies Stripe's timestamped HMAC signature against the raw request body. Processed event IDs are stored in `webhook_events` so duplicate delivery does not repeat the state change. A successful event confirms an active booking and its inventory in a transaction; a late successful payment for an expired hold creates a full refund instead. A failed event leaves the hold pending so the user can retry before expiration. A scheduled job cancels open PaymentIntents after their holds expire.

The success handling is one method, `applySucceededIntent`, used by two callers. The webhook passes the event's PaymentIntent. `syncPaymentFromStripe(paymentId)` (service only, no endpoint; added by the Team Leader for the evaluation seed, A-68) re-reads the PaymentIntent from Stripe itself. Both check the amount in minor units, the currency and the booking metadata against the stored payment, mark the payment paid once, and confirm the booking (or refund in full if the hold already expired) in one transaction. If the payment is already paid, the sync does nothing without calling Stripe, and a webhook arriving after a sync changes nothing.

Hotel cancellation is a two-step flow at `POST /api/hotel-bookings/:id/cancel`. The first request uses `{ "confirm": false }` and returns the refund percentage, amount, currency and local days before check-in without changing the reservation or inventory. The confirmation request uses `{ "confirm": true, "expectedRefundAmount": ..., "expectedRefundPercent": ... }`. The server recomputes the quote inside the transaction and rejects a stale quote so the user must preview again. A positive refund creates a Refund record, calls Stripe's Refunds API, records its status, and notifies the user. A zero-refund cancellation still requires confirmation but creates no Stripe refund. `GET /api/refunds/:id` exposes only the owner's refund.

## Design decisions

- Prices, PaymentIntents and refunds use EGP (`PLATFORM_CURRENCY`, A-67; it was USD until the evaluation pack). Amounts are taken from the booking, rounded to 2 decimals, and converted to Stripe minor units only at the API boundary.
- The server stores Stripe IDs, amount, currency, attempt number, status and error text; it does not store card data or PaymentMethod IDs.
- Booking confirmation only happens after signature verification and a successful PaymentIntent event. The booking state and inventory update share a transaction.
- A payment is marked paid only from Stripe's own data: a signed webhook event, or the PaymentIntent read back from Stripe by `syncPaymentFromStripe`. Both use the same checks and the same transaction (A-68).
- Event IDs are persisted for webhook idempotency. Refund calls use the refund record ID as Stripe's idempotency key.
- Booking policy snapshots are immutable inputs to cancellation refund calculations.
- Hotel cancellation is previewed before it is committed; confirmation is bound to the exact refund amount and percent shown to the user.

## Questions a TA may ask

1. **Why doesn't the client send the amount?** The server reads the total from the owner-scoped booking to prevent changing the charge amount.
2. **Why is a booking not confirmed when the payment request returns?** Confirmation waits for Stripe's signed webhook, which is the authoritative payment result.
3. **How do you validate a webhook?** The handler checks Stripe's timestamp and compares an HMAC-SHA256 signature over the timestamp and exact raw body.
4. **How do you prevent duplicate webhook work?** A unique webhook event ID is stored transactionally with the status and inventory changes.
5. **What if payment succeeds after a hold expires?** The expired booking is not confirmed; a full refund is recorded and sent to Stripe.
6. **How is a retry represented?** Each attempt gets a separate Payment document and Stripe PaymentIntent, with an increasing attempt number.
7. **Where does the refund percentage come from?** It is selected from the cancellation tiers copied onto the booking when it was created, using the hotel-local days before check-in. Hotel cancellation returns that quote first and checks it again when the user confirms.
8. **Why does hotel cancellation need two calls?** HTL-21 says the user must see the refund first. `confirm: false` returns the quote without side effects, and `confirm: true` must repeat the quoted amount and percent. The server recomputes the quote in the transaction and answers 409 `REFUND_QUOTE_CHANGED` if it differs (A-600).

## Frontend: checkout (Milestone 2)

Both booking flows end at `/checkout/[type]/[id]` (`FLIGHT` from Member 4's summary, `HOTEL` from the hotel booking page). The server page reads the booking and its policy snapshot with the user's cookies and picks the step: pay, retry after a decline, processing, paid, expired or cancelled. The client form asks the traveller to tick "I accept", records it (`accept-policies`), lets Stripe.js turn the card into a `pm_` id inside Stripe's iframe, and calls `POST /api/payments` (or `/payments/:id/retry` after a decline). The server sets the amount. A declined card shows Stripe's reason and the form stays open while the hold lasts. Otherwise the traveller goes to `/checkout/[type]/[id]/result`, which re-reads the booking every 2 seconds until the webhook makes it Confirmed, then shows the reference and links to the booking details.

More questions a TA may ask, about the frontend:

9. **Does card data reach our server?** No. The card is typed into Stripe's iframe; our JavaScript and backend only see the `pm_` id.
10. **Why load Stripe.js with a script tag?** The frontend rules forbid new npm packages without the leader's OK; `@stripe/stripe-js` only loads the same script from js.stripe.com (A-602).
11. **How does the result page know the payment worked?** It doesn't guess: it shows "confirmed" only when the booking's status from the backend is Confirmed, which only the signed webhook sets (A-601).
12. **What happens after a decline?** The attempt is stored as Failed with Stripe's message; the page shows it and the next try uses the retry endpoint, creating attempt 2.
13. **Why does the card form mount from an effect as well as from `<Script onReady>`?** Once Stripe.js is cached, `next/script` calls `onReady` only once per component. In dev, React Strict Mode runs the effect cleanup (which destroys the card) and then the effect again, so a second checkout without a page reload lost its card box while Pay stayed enabled. The effect now mounts the card too; `mountCard` does nothing until Stripe.js has loaded or when a card already exists, so there is never a second card.

## Verification status

`test/e2e/payments.e2e-spec.ts` (22 tests, Stripe mocked through `fetch`) covers traveller-role enforcement, one active attempt per booking, retry only after failure, hotel and flight policy acceptance and payment blocking, server-priced platform-currency PaymentIntents (with `automatic_payment_methods` and no redirects), rejection of any other currency, webhook signature checks, idempotent success and failure handling, amount/currency mismatch rejection, late success after expiry (booking Expired, rooms released, full refund), duplicate-charge refunds, failed refund state and notifications, cancellation state and hotel-local date rules, the two-step hotel refund preview and confirmation (including stale and zero-refund quotes), Swagger response schemas, and the flight refund hook. Typecheck and build pass. The payments suite passes 22/22 and the hotel-booking suite 22/22. In full parallel runs, 571 to 574 of 576 tests pass. The failures are `read ECONNRESET` on Swagger/robustness HTTP requests in several members' suites, and every one of those suites passes when rerun on its own. On 2026-11-20 the flow was also run live against Stripe test mode from Swagger, with `stripe listen` forwarding `payment_intent.succeeded`, `payment_intent.payment_failed` and `refund.updated`. A `pm_card_visa` payment was confirmed by its signed webhook, the two-step cancellation refund reached REFUNDED, `pm_card_chargeDeclined` failed with a notification, and a retry confirmed the booking. With newer Stripe CLI versions, `stripe listen` needs `--events`, and in PowerShell the comma-separated list must be quoted.
