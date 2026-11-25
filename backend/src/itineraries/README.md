# `itineraries/`: Itineraries & budgets

**Owner: Member 7.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-10, ITN-12, ITN-14, ITN-16, ITN-18, ITN-20, ITN-21, GEN-09, GEN-10, A-29 to A-31, A-32, A-44, A-47, A-50 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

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
- `POST /api/reports` with `targetType: "ITINERARY"`
- `PATCH /api/admin/reports/:id` to dismiss, hide or delete a reported itinerary
- `PATCH /api/admin/content/itinerary/:id/hide` to hide or unhide directly
- `DELETE /api/admin/content/itinerary/:id` to delete directly

## Schemas

- Itinerary (embedded days, activities, budgets, transport costs)

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/content-moderation.md`

## Status

Schema registered. Itinerary reports and admin moderation are registered through `ModerationRegistry`; reports require public visibility, and hidden itineraries are excluded from public search/detail. Admin deletion preserves independent clones and cleans up unreferenced activity images.

## Notes

- Day number and date are derived from the array position (A-44); never store them.
- Route order: `/itineraries/public/...` before `/itineraries/:id`, `/days/reorder` before `/days/:dayId`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.

## Access control

Every private itinerary, activity, budget and transport-cost route declares `@Roles(Role.USER)`. The global authentication guard runs first (401 for guests), then the role guard returns 403 for admins and moderators before parameter or body validation. The handlers still use `requireUser()` to pass the authenticated owner to the service; service queries enforce ownership and return 404 for another traveller's resource. Public itinerary search and detail remain guest-accessible, while cloning is restricted to travellers.
