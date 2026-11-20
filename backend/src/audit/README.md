# `audit/`: Audit log

**Owner: Member 1 (Team Leader); the list endpoint belongs to Member 2.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** GEN-07, A-33 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `GET /api/admin/audit-logs (Member 2, in `accounts/`)`

## Schemas

- AuditLog

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/shared-services.md (Phase 3)`

## Status

Done in Phase 3: `AuditLogService.log()` and `list()` (with `AuditLogQueryDto`/`AuditLogDto` for Member 2's endpoint), tested. Usage: [shared-services.md](../../../docs/contracts/shared-services.md).

## Notes

- Append-only. Admin and moderator actions call `AuditLogService.log()`; never write the collection directly.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
