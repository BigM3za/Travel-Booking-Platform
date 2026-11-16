# `payments/`: Payments & refunds

**Owner: Member 6.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** PAY-01, PAY-02, PAY-03, PAY-04, HTL-21, A-06, A-35, A-42 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `GET /api/bookings/:type/:id/policies`
- `POST /api/bookings/:type/:id/accept-policies`
- `POST /api/payments`
- `POST /api/payments/:id/retry`
- `GET /api/payments/:id`
- `POST /api/payments/webhook`
- `GET /api/refunds/:id`
- `POST /api/hotel-bookings/:id/cancel` (hotel cancellation and refund)

## Schemas

- Payment
- Refund
- WebhookEvent

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/booking-states.md`

## Status

Policy, Stripe PaymentIntent, webhook, hotel cancellation and refund routes are implemented. Sixteen payment e2e tests cover traveller-role enforcement, duplicate-attempt prevention and retry after failure, policy acceptance/payment blocking, server-priced USD payment creation and owner lookup, invalid and valid signed webhooks, duplicate-charge and late-payment refunds, expiry cancellation, state transitions, local-date cancellation/refund tiers, Swagger response schemas, and the flight refund hook. Typecheck, build, payment e2e (16/16), and hotel-booking e2e (10/10) passed. In the full suite, 33/34 suites and 435/436 tests passed; an unrelated Member 4 Swagger request hit ECONNRESET, and that suite passed 7/7 on isolated rerun. Zero-refund cancellation and flight policy/currency cases remain. Member 4 still needs to call `createFlightCancellationRefund()` inside the FLT-26 transaction and `processCancellationRefund()` after commit. A real Stripe test-mode payment/refund and Stripe CLI webhook run have not been performed.

## Notes

- The raw request body is available as `req.rawBody` (main.ts uses `rawBody: true`) for the Stripe signature check.
- Mark the webhook `@SkipAuth()`; Stripe authenticates with its signature, not a cookie.
- Needs `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; amounts in USD via `common/money.ts`.
- Stripe keys are optional in environment validation; payment routes return a configuration error when they are not supplied.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
