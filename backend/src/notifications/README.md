# `notifications/`: Notifications

**Owner: Member 1 (Team Leader).** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** GEN-01, A-34 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `GET /api/notifications (with unread count)`
- `PATCH /api/notifications/:id/read`

## Schemas

- Notification

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/shared-services.md (Phase 3)`

## Status

Schema registered. Service and endpoints come in Phase 3 (shared services).

## Notes

- Every module creates notifications only through `NotificationsService.notify()`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
