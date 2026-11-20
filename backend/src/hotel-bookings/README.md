# `hotel-bookings/`: Hotel booking

**Owner: Member 6.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements covered by this PR:** HTL-16, HTL-18, HTL-20, HTL-22, GEN-11, A-08, A-35, A-36, A-39 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/hotel-bookings`
- `GET /api/hotel-bookings`
- `GET /api/hotel-bookings/:id`
- `GET /api/hotels/:id/reservations`

## Schemas

- HotelBooking

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/room-availability.md`
- `docs/contracts/booking-states.md`

## Status

Controllers and services in this PR implement atomic holds, owner views, moderator reservation views, and expiry/completion jobs. E2E tests (22) cover holds, concurrency, conflicts, date and occupancy validation, pricing snapshots, ownership, grouping and pagination, moderator scoping, expiry and completion. Payment confirmation and cancellation/refund endpoints are handled separately.

## Notes

- Hold all rooms in one transaction by inserting RoomNight documents (the unique index is the guard).
- Room rates and hotel policies are snapshotted on HotelBooking at hold time.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
