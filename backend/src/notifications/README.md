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

Done in Phase 3: `NotificationsService` (`notify`, `notifyMany`) and both endpoints, e2e tested. The endpoints answer 401 until Member 2's auth guard puts the user on `request.user` (A-53). Usage: [shared-services.md](../../../docs/contracts/shared-services.md).

## Notes

- Every module creates notifications only through `NotificationsService.notify()`.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
