# `exchange-rates/`: Exchange rates

**Owner: Member 1 (Team Leader).** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** ITN-18, A-28 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- None of its own; Member 7's budget summary uses the service.

## Schemas

- ExchangeRate

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/shared-services.md (Phase 3)`

## Status

Schema registered. `ExchangeRatesService` (FXRatesAPI, daily cache, fallback) comes in Phase 3.

## Notes

- Needs `FXRATES_API_KEY` in backend/.env.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
