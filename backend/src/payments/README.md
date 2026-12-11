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

Policy, Stripe PaymentIntent, webhook, two-step hotel cancellation (refund preview, then confirm) and refund routes are implemented. 22 payment e2e tests pass with Stripe mocked; see docs/explanations/payments.md for coverage. Member 4's flight cancellation calls `createFlightCancellationRefund()` in its transaction and `processCancellationRefund()` after commit. Verified live in Stripe test mode from Swagger with `stripe listen` on 2026-11-20 (payment, webhook confirmation, declined card and retry, cancellation refund).

## Notes

- The raw request body is available as `req.rawBody` (main.ts uses `rawBody: true`) for the Stripe signature check.
- Mark the webhook `@SkipAuth()`; Stripe authenticates with its signature, not a cookie.
- Needs `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; amounts in EGP (`PLATFORM_CURRENCY`, A-67) via `common/money.ts`.
- Stripe keys are optional in environment validation; payment routes return a configuration error when they are not supplied.
- `syncPaymentFromStripe(paymentId)` confirms a payment through the webhook's success path after reading its PaymentIntent back from Stripe. It is a service method for the evaluation seed (A-68), not an endpoint.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
