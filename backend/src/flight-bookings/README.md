# `flight-bookings/`: Flight booking

**Owner: Member 4.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** FLT-12 (a, b), FLT-19, FLT-21, FLT-22, FLT-23, FLT-25, FLT-26, FLT-29, GEN-11, A-05, A-08, A-09, A-20, A-21, A-36, A-37 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/flight-bookings/hold`
- `POST /api/flight-bookings`
- `GET /api/flight-bookings`
- `GET /api/flight-bookings/:id`
- `POST /api/flight-bookings/:id/cancel`
- `GET /api/flight-bookings/:id/e-ticket`
- `GET /api/flights/:id/bookings`
- `GET /api/flights/:id/passengers/export`

## Schemas

- FlightBooking

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/cabin-inventory.md`
- `docs/contracts/booking-states.md`

## Status

Schema registered. Hold, expiry job and the concurrency test first (due Sun 8 Nov).

## Notes

- Never read seat counts and then write them: use the atomic operations in the cabin-inventory contract.
- `ScheduleModule` is already registered in AppModule for the expiry and completion jobs.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
