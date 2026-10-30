# `reference-data/`: Reference data

**Owner: Member 1 (Team Leader).** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** GEN-12, FLT-02 (seed), A-01, A-02, A-07, A-11, A-40, A-43 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `GET /api/countries`
- `GET /api/cities?countryCode=`
- `GET /api/currencies`
- `GET /api/attractions?cityId=`

## Schemas

- Country
- City
- Airport (served by Member 3's GET /api/airports)
- Attraction
- Currency

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Status

Done in Phase 2: endpoints, Swagger, e2e test (`test/e2e/reference-data.e2e-spec.ts`).

## Notes

- Read-only, seeded by `npm run seed` with the original dataset IDs as `_id`.
- Other modules inject `ReferenceDataService` (`cityExists`, `countryExists`) or the exported models.
- This is the example module: copy its controller shape (tag, `REQ-ID: summary`, `ListQueryDto`, envelope, `@ApiStandardErrors`).

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
