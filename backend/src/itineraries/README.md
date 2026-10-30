# `itineraries/`: Itineraries & budgets

**Owner: Member 7.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-10, ITN-12, ITN-14, ITN-16, ITN-18, ITN-20, ITN-21, A-29 to A-31, A-44, A-47 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/itineraries`
- `GET /api/itineraries`
- `GET /api/itineraries/:id`
- `PATCH /api/itineraries/:id`
- `DELETE /api/itineraries/:id`
- `POST /api/itineraries/:id/days`
- `PATCH /api/itineraries/:id/days/:dayId`
- `DELETE /api/itineraries/:id/days/:dayId`
- `PATCH /api/itineraries/:id/days/reorder`
- `POST /api/itineraries/:id/days/:dayId/activities`
- `PATCH /api/activities/:id`
- `DELETE /api/activities/:id`
- `POST /api/activities/:id/images`
- `DELETE /api/activities/:id/images/:imageId`
- `POST /api/itineraries/:id/days/:dayId/budgets`
- `PATCH /api/budgets/:id`
- `DELETE /api/budgets/:id`
- `POST /api/itineraries/:id/transport-costs`
- `PATCH /api/transport-costs/:id`
- `DELETE /api/transport-costs/:id`
- `GET /api/itineraries/:id/budget-summary`
- `GET /api/itineraries/public/search`
- `GET /api/itineraries/public/:id`
- `POST /api/itineraries/:id/clone`

## Schemas

- Itinerary (embedded days, activities, budgets, transport costs)

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/content-moderation.md`

## Status

Schema registered. Itinerary and day endpoints with reorder first (due Sun 8 Nov).

## Notes

- Day number and date are derived from the array position (A-44); never store them.
- Route order: `/itineraries/public/...` before `/itineraries/:id`, `/days/reorder` before `/days/:dayId`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
