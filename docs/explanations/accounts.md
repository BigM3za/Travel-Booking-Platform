# Member 2: Accounts and administration

Owner: **Ziad Abdou**. Implementation branch: `member-2`. This document describes the implementation in that branch; merge its prerequisite integration PR and implementation PR before using these endpoints on `develop`.

## What is implemented

All 18 Member 2 routes are in `backend/src/accounts`. Controllers validate DTOs and return explicit response shapes. Services implement account, session and administration rules. The existing Mongoose models and shared audit/notification services are reused. Swagger is at `/api/docs`; the walkthrough is [accounts-demo.md](../api/accounts-demo.md).

| Routes | Requirements | Behaviour |
|---|---|---|
| POST `/auth/register` | ACC-01 | Trimmed name, normalized unique email, valid password and explicit terms/privacy consent; always USER |
| POST `/auth/login`, GET `/auth/me` | ACC-04, ACC-05, ACC-19 | Four roles, generic invalid-credentials error, distinct account-status errors, role/profile response, cookies only |
| POST `/auth/logout`, POST `/auth/refresh` | ACC-06, ACC-19 | Server-side revocation, idle expiry and single-use refresh rotation |
| PATCH `/auth/change-password` | ACC-08 | Verify current password, validate a different new password, revoke all sessions |
| GET/PATCH `/users/me` | ACC-09 | Read/edit own name, phone and supported display currency; invalid fields prevent the whole update |
| DELETE `/users/me` | ACC-12 | USER only, `{ "confirm": true }`, block upcoming confirmed bookings, revoke sessions and mark DEACTIVATED |
| POST `/admin/users/:id/reset-password` | ACC-07a | Admin-selected temporary password, forced change on next login, revoke all old sessions |
| POST `/admin/moderators` | ACC-13 | Exactly one existing provider matching AIRLINE_MODERATOR or HOTEL_MODERATOR; forced password change |
| GET `/admin/accounts` | ACC-14 | Literal name/email search, role/status filters and shared pagination |
| PATCH `/admin/accounts/:id/suspend` and `/reactivate` | ACC-15, ACC-16 | Users/moderators only; revoke sessions, audit and notify; bookings untouched |
| PATCH `/admin/providers/:type/:id/deactivate` and `/reactivate` | ACC-15 | Call provider-owned `setActive`; audit and notify assigned moderators; bookings untouched |
| GET `/admin/bookings` | ACC-17 | Read-only flight/hotel union, user/provider details, travel-date/status/type filters, global pagination |
| GET `/admin/audit-logs` | GEN-07 | Admin-only shared audit-log listing |

Every path above is prefixed with `/api`. Admin account creation remains seed-only (ACC-18). Email verification, email password recovery and analytics are intentionally outside the mandatory scope.

## Authentication and authorization

`AccountsModule` registers `JwtAuthGuard`, `RolesGuard` and `ModeratorAssignmentGuard` as global guards using `APP_GUARD`. No change to `app.module.ts` is needed. Other modules import `Roles`, `CurrentUser`, `AssignedProvider`, `assertOwner` and `assertModeratorAssignment` from `accounts/`; see [auth.md](../contracts/auth.md).

`@Public()` allows guests and optionally authenticates an access cookie. Invalid supplied credentials are rejected. Login, register, refresh and logout use a separate internal `@SkipAuth()` marker because they handle credentials directly. No production code accepts `x-test-user` or a bearer token. Existing isolated module tests can override the auth guard through the test helper; account tests run with the real guard.

The guard reads the user from the database on every authenticated request, checks status, validates the server session, and sets the agreed `AuthUser { id, email, role, moderatorAssignment? }`. Role changes therefore take effect without waiting for the access token to expire. Suspended/deactivated users are rejected immediately. Temporary-password accounts may only use `/auth/me`, `/auth/change-password` and `/auth/logout` until they change their password. Logout is idempotent and can use a valid refresh cookie when the access cookie has expired.

Browser mutation requests with an Origin header must match the server origin or configured CORS origins. Both cookies are httpOnly, SameSite=Lax and scoped to `/api`; production adds Secure. Tokens never appear in response JSON. The access cookie lasts 15 minutes. The refresh cookie is a browser-session cookie; the database enforces its sliding idle expiry, so closing the browser does not create a persistent login cookie.

## Passwords, tokens and sessions

Passwords use the team's bcrypt helper, cost 12, and require at least 8 characters, a letter and a digit. Inputs exceeding 72 UTF-8 bytes are rejected because bcrypt truncates beyond that boundary. Email normalization happens before validation/lookup; the unique index handles simultaneous registrations. Duplicate registration returns a field-level 400 for `email`.

The token service implements a deliberately limited HS256 JWT profile with Node's built-in HMAC and timing-safe signature comparison. It accepts only HS256, validates issuer, audience, token kind, issued-at time and ObjectId identifiers, and requires access expiry. Separate signing keys must be distinct and at least 32 bytes. There is no configurable algorithm or unsigned-token mode. Refresh tokens have unique random identifiers and no fixed JWT expiry: their validity comes from the server session's sliding 30-minute idle timeout. Their SHA-256 hashes, not raw values, are stored.

Each successful authenticated request advances `lastActivityAt` and `expiresAt`. Refresh atomically compares and replaces the stored token hash: only one of two concurrent refreshes succeeds. The losing request gets 401 and must not retry the consumed token. Clients should serialize refresh requests. MongoDB TTL is housekeeping; queries themselves reject expired/revoked sessions immediately.

Login failures use an atomic update pipeline. Five consecutive failures lock the account for 15 minutes, even if requests arrive concurrently. A correct password cannot bypass a live lock. Once the lock expires, a new failure starts at one; a successful login resets the counter. The lock response includes remaining seconds in its message.

Login, password changes and administrative writes use MongoDB transactions where multiple records must move together. A password change/reset revokes every device's sessions. Admin account/provider mutation, audit and notifications succeed or roll back together. Tests deliberately make audit logging fail to verify rollback.

## Profile, deactivation and integration boundaries

The self-deactivation query checks confirmed flight segments with future departures (including a future return segment) and confirmed hotel stays whose checkout is still ahead. It accepts existing string/ObjectId references in the other modules' original schemas. A user must cancel those bookings first. Pending, cancelled and past bookings do not block deactivation.

A-50 reserves `isHidden` for moderator decisions. Deactivation changes the account status; public content readers exclude DEACTIVATED authors. The existing itinerary search needed a narrow fix to exclude both historical string owner IDs and ObjectIds. An end-to-end test creates, publishes and then deactivates an author's itinerary to prove it disappears without touching `isHidden`.

Remaining team integration work is explicit:
- Member 8 must apply A-50 to posts/comments; Member 5 must show deactivated review authors as `Deleted user`. Their endpoints are still skeletons in the checked-out `develop` baseline.
- Members 3/5 must exclude inactive providers in catalogue search/details; Members 4/6 must reject new holds/payments for inactive providers. This PR supplies provider status changes, not those members' booking/search workflows.
- Booking/payment owners must coordinate account eligibility checks with confirmation to prevent a new confirmation racing self-deactivation. Member 2 checks currently confirmed bookings; it does not take ownership of payment confirmation.
- Other modules' ObjectId property declarations should use `SchemaTypes.ObjectId` for `@Prop` metadata. Member 2 corrects its own Session/User fields; no Atlas migration or collection cleanup was run.

The provider-owned `setActive(id, isActive, session?)` methods retain the agreed two-argument contract and add an optional transaction session. They live in their owners' modules. The shared registry change only fixes a TypeScript return type for heterogeneous models. These supporting changes were explicitly authorized by Ziad in this session and remain separately reviewable.

## Validation performed

Node **26** was installed in a temporary runtime because the machine's default Node is 25. The lockfile was installed unchanged. Checks: TypeScript typecheck, Nest build, and the complete Jest suite: **12 suites, 157 tests passed**. Tests use `mongodb-memory-server` replica sets, never the shared Atlas database. The new account coverage includes concurrency, expiry, role/ownership failures, input rejection, rollback, public-content deactivation and all 18 Swagger operations. Expected simulated-audit/FX error logs are part of negative tests.

## Questions to prepare for evaluation

1. **Why keep a session document if there is a JWT?** JWT expiry alone cannot enforce immediate logout, suspension, password-reset revocation or a sliding idle timeout. Each request checks both.
2. **Why are refresh tokens hashed?** A database read should not reveal a directly reusable cookie. Refresh compares a digest and atomically rotates it.
3. **How do you prevent five parallel login failures being counted as one?** A database update pipeline increments and applies the lock in one atomic write; it does not read/increment/save in application memory.
4. **How are passwords stored?** With salted bcrypt at cost 12 using the team's common helper. Neither API responses nor audit entries contain passwords/hashes.
5. **Why does changing a password log out every device?** Every session for the user is revoked in the password-update transaction. Previously issued access JWTs fail the next session check.
6. **How are moderators restricted?** Their database account contains one matching provider assignment. The role guard and provider-assignment guard/helper enforce both role and exact provider identity.
7. **Why combine bookings before paginating?** Paginating each type independently produces incorrect ordering, totals and page sizes. `$unionWith` normalizes both types, then `$facet` computes the combined page and count.
8. **What happens if audit writing fails after suspension?** The transaction aborts, including status change, session revocations and notifications. A regression test verifies this behaviour.
