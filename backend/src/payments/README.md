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

Policy, Stripe PaymentIntent, webhook, hotel cancellation and refund routes are implemented. Five e2e tests cover traveller-role enforcement, policy acceptance/payment blocking, server-priced USD payment creation and owner lookup, invalid and valid signed webhooks with duplicate delivery, and a successful hotel cancellation refund. Retry attempts, payment failure, late-payment refund, expiry cancellation, refund failure, notification assertions, and flight-booking integration still need coverage before the requirements are Done.

## Notes

- The raw request body is available as `req.rawBody` (main.ts uses `rawBody: true`) for the Stripe signature check.
- Mark the webhook `@SkipAuth()`; Stripe authenticates with its signature, not a cookie.
- Needs `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; amounts in USD via `common/money.ts`.
- Stripe keys are optional in environment validation; payment routes return a configuration error when they are not supplied.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
