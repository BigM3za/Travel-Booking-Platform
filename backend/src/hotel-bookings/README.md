# `hotel-bookings/`: Hotel booking

**Owner: Member 6.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** HTL-16, HTL-17, HTL-18, HTL-20, HTL-21, HTL-22, GEN-11, A-08, A-35, A-36, A-39 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/hotel-bookings`
- `GET /api/hotel-bookings`
- `GET /api/hotel-bookings/:id`
- `POST /api/hotel-bookings/:id/cancel`
- `GET /api/hotels/:id/reservations`

## Schemas

- HotelBooking

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/room-availability.md`
- `docs/contracts/booking-states.md`

## Status

Controllers and services are implemented for holds, owner views, moderator reservation views, expiry/completion jobs, cancellation and policy-based refunds. E2E and concurrency tests are still required before these requirements are Done.

## Notes

- Hold all rooms in one transaction by inserting RoomNight documents (the unique index is the guard).
- Room rates and policies are snapshots on HotelBooking; the separate `payments/` module handles policy acceptance, payment confirmation and refund requests.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
