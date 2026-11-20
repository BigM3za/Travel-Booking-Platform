# `common/`: shared code

**Owner: Member 1 (Team Leader).** Changes here affect every module, so they go through the Team Leader as a small, separate PR.

| File | What it gives you |
|---|---|
| `enums/` | Roles, account status, GEN-11 booking states with `canTransition()`, cabin classes, passenger types, room-night kinds, payment/refund statuses, content types |
| `constants.ts` | Every Excel limit (hold 10 min, page size 10, image rules, field lengths), the supported currencies, `PLATFORM_CURRENCY`, cookie names |
| `schemas/` | Embedded subschemas: `ImageRef`, `CancellationTier`, `PolicyAcceptance`, `Cancellation` |
| `errors.ts`, `filters/all-exceptions.filter.ts` | The single error shape; throw Nest exceptions with `{ code, message }` |
| `dto/list-query.dto.ts`, `dto/paginated.dto.ts`, `pagination.ts` | `ListQueryDto` (page, limit, sort), the list envelope and `paginate()` |
| `swagger/` | `ApiErrorDto`, `@ApiStandardErrors(...)`, `@ApiPaginatedResponse(Dto)` |
| `decorators/public.decorator.ts` | `@Public()` for guest endpoints (honoured by Member 2's guard) |
| `time.ts` | Time-zone helpers (luxon): `localToUtc`, `utcToLocal`, `localDateOf`, `todayIn`, `dateOnlyToUtc`, `addDays` |
| `money.ts` | `roundMoney`, `toMinorUnits` (A-42) |
| `security/password.ts` | `hashPassword`, `verifyPassword`, the ACC-01 password rule (A-51) |

How to use each one: [docs/contracts/api-conventions.md](../../../docs/contracts/api-conventions.md).
