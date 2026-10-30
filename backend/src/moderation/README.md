# `moderation/`: Content reports & moderation

**Owner: Member 8.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** GEN-09, GEN-10, A-32, A-33 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/reports`
- `GET /api/admin/reports`
- `PATCH /api/admin/reports/:id`
- `PATCH /api/admin/content/:type/:id/hide`
- `DELETE /api/admin/content/:type/:id`

## Schemas

- Report

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/content-moderation.md`

## Status

Schema registered. Reports and admin moderation (due Sat 14 Nov).

## Notes

- Every moderation action writes an audit entry through `AuditLogService` (Phase 3).

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
