# `payments/`: Payments & refunds

**Owner: Member 6.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** PAY-01, PAY-02, PAY-03, PAY-04, A-06, A-35, A-42 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `GET /api/bookings/:type/:id/policies`
- `POST /api/bookings/:type/:id/accept-policies`
- `POST /api/payments`
- `POST /api/payments/:id/retry`
- `GET /api/payments/:id`
- `POST /api/payments/webhook`
- `GET /api/refunds/:id`

## Schemas

- Payment
- Refund
- WebhookEvent

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/booking-states.md`

## Status

Schemas registered. Payment contract due Fri 6 Nov.

## Notes

- The raw request body is available as `req.rawBody` (main.ts uses `rawBody: true`) for the Stripe signature check.
- Mark the webhook `@Public()`; Stripe authenticates with its signature, not a cookie.
- Needs `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`; amounts in USD via `common/money.ts`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
