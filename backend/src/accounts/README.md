# `accounts/`: Accounts & administration

**Owner: Member 2.** Only the owner changes this folder; anyone else asks the owner or the Team Leader (CLAUDE.md).

**Requirements:** ACC-01, ACC-04, ACC-05, ACC-06, ACC-07a, ACC-08, ACC-09, ACC-10, ACC-11, ACC-12, ACC-13, ACC-14, ACC-15, ACC-16, ACC-17, ACC-19, GEN-07 (list), A-15 to A-19, A-41, A-51 (full rows in [traceability.md](../../../docs/requirements/traceability.md)).

## Endpoints

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `POST /api/auth/refresh`
- `PATCH /api/auth/change-password`
- `GET /api/auth/me`
- `GET /api/users/me`
- `PATCH /api/users/me`
- `DELETE /api/users/me`
- `POST /api/admin/users/:id/reset-password`
- `POST /api/admin/moderators`
- `GET /api/admin/accounts`
- `PATCH /api/admin/accounts/:id/suspend`
- `PATCH /api/admin/accounts/:id/reactivate`
- `PATCH /api/admin/providers/:type/:id/deactivate`
- `PATCH /api/admin/providers/:type/:id/reactivate`
- `GET /api/admin/bookings`
- `GET /api/admin/audit-logs`

## Schemas

- User
- Session

Field-by-field design and indexes: [docs/data-model.md](../../../docs/data-model.md).

## Contracts

- `docs/contracts/provider-status.md`

## Status

Implemented on `member-2` by Ziad Abdou: all 18 endpoints, global guards, sessions, admin operations and tests. Pending team-leader review/merge. See `docs/explanations/accounts.md`, `docs/contracts/auth.md` and `docs/api/accounts-demo.md` for implementation, integration boundaries and the evaluation walkthrough.

## Notes

- Guards: honour `@Public()` from `common/decorators/public.decorator.ts`; cookie names are in `common/constants.ts`.
- Hash and check passwords only with `common/security/password.ts` (the seeded accounts use it, A-51).
- Requires distinct `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values, each at least 32 bytes. Validation and provider-owned methods are included in the separate integration PR. No `.env` file is committed.

## Conventions

Follow [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md): `@ApiTags`, `@ApiOperation({ summary: 'REQ-ID: ...' })`, DTO validation, `ListQueryDto` + `paginate()` for lists, the shared error shape, and an e2e test copied from `test/e2e/reference-data.e2e-spec.ts`.
