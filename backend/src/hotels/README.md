# `hotels/`: Hotels catalog, search & reviews

**Owner: Member 5 (Eyad Alsayed).** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** HTL-01, HTL-02, HTL-03, HTL-04, HTL-05, HTL-06, HTL-08, HTL-09, HTL-10, HTL-11, HTL-12, HTL-15, HTL-23, HTL-24, ITN-25, A-24 to A-27, A-45, A-48, A-49 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/hotels`
- `GET /api/hotels/search`
- `GET /api/hotels/:id`
- `PATCH /api/hotels/:id`
- `POST /api/hotels/:id/images`
- `DELETE /api/hotels/:id/images/:imageId`
- `PUT /api/hotels/:id/policies`
- `POST /api/hotels/:id/rooms`
- `PATCH /api/hotels/:id/rooms/:roomId`
- `DELETE /api/hotels/:id/rooms/:roomId`
- `POST /api/hotels/:id/rooms/:roomId/availability`
- `PATCH /api/hotels/:id/rooms/:roomId/availability`
- `GET /api/hotels/:id/availability`
- `GET /api/hotels` (hotel list, paginated; admins also see deactivated hotels)
- `GET /api/hotels/:id/rooms/available`
- `GET /api/itineraries/:id/hotels`
- `GET /api/hotel-bookings/:id/review` (my review of this reservation, or null)
- `POST /api/hotel-bookings/:id/review`
- `PATCH /api/reviews/:id`
- `DELETE /api/reviews/:id`
- `GET /api/hotels/:id/reviews`

## Schemas

- Hotel
- Room
- RoomNight
- Review

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/room-availability.md`
- `docs/contracts/provider-status.md`
- `docs/contracts/content-moderation.md`

## Status

- PR 1 (feature/HTL-01-hotel-profile): HTL-01, HTL-02 (profile), HTL-03, HTL-05 (room fields), HTL-09, HTL-10 done.
- PR 2 (feature/HTL-03-rooms-availability): HTL-04, HTL-05 (availability), HTL-06, HTL-08 done.
- PR 3 (feature/HTL-11-hotel-search): HTL-11, HTL-12, HTL-15, HTL-02 (available rooms), ITN-25 done; `AvailabilityService.findFreeRooms` exported.
- PR 4 (feature/HTL-23-reviews): HTL-23, HTL-24, HTL-02 (reviews) done; REVIEW moderation handler registered (GEN-10).
- How it works and design decisions: [docs/explanations/hotels.md](../../../docs/explanations/hotels.md).

## Notes

- Hotel "today" is `todayIn(city.timezone)` from `common/time.ts` (A-02).
- Declare `GET /api/hotels/search` before `GET /api/hotels/:id`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
