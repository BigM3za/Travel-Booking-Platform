# `flights/`: Flights catalog & search

**Owner: Member 3.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** FLT-01, FLT-02, FLT-03, FLT-04, FLT-05, FLT-06, FLT-08, FLT-09, FLT-11, FLT-12 (a, c), FLT-15, FLT-17, FLT-30, GEN-06, ITN-26, A-23, A-38, A-46 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/airlines`
- `GET /api/airlines/:id`
- `PATCH /api/airlines/:id`
- `POST /api/airlines/:id/logo`
- `PUT /api/airlines/:id/baggage-policy`
- `PUT /api/airlines/:id/cancellation-policy`
- `GET /api/airports`
- `POST /api/flights`
- `GET /api/flights/search`
- `GET /api/flights/:id`
- `PATCH /api/flights/:id`
- `POST /api/flights/:id/cancel`
- `POST /api/flights/:id/cabins`
- `PATCH /api/flights/:id/cabins/:cabinId`
- `GET /api/itineraries/:id/flights`

## Schemas

- Airline
- Flight (embedded Cabin)
- Airport is read from `reference-data/`

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/cabin-inventory.md`
- `docs/contracts/provider-status.md`

## Status

Schemas registered. Cabin inventory fields to agree with Member 4 by Tue 3 Nov.

## Notes

- Use `common/time.ts` (`localToUtc`, `utcToLocal`, `localDateOf`) for airport time zones.
- Declare `GET /api/flights/search` before `GET /api/flights/:id`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
