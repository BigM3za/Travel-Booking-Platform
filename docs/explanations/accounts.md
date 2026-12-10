# Member 2: Accounts and administration

Owner: **Ziad Abdou**. The backend integration review used `develop` commit `8003bd5` on 2026-11-20. The Milestone 2 frontend review used `develop` commit `c8b892c` on 2026-12-08. See [requirement traceability](../requirements/traceability.md).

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

Browser mutation requests with an Origin header must match the server origin or a configured CORS origin. Login and refresh issue both cookies with `HttpOnly`, `SameSite=Lax` and `Path=/` so private Next.js pages can forward the session to `GET /api/auth/me`. Production also sets `Secure`. Refresh and login with an existing auth cookie clear legacy copies scoped to `/api`. Logout, password change and self-deactivation clear both paths. The access cookie lasts 15 minutes. The refresh cookie lasts for the browser session, subject to the database's sliding idle expiry.

## Passwords, tokens and sessions

Passwords use the team's bcrypt helper, cost 12, and require at least 8 characters, a letter and a digit. Inputs exceeding 72 UTF-8 bytes are rejected because bcrypt truncates beyond that boundary. Email normalization happens before validation/lookup; the unique index handles simultaneous registrations. Duplicate registration returns a field-level 400 for `email`.

The token service implements a deliberately limited HS256 JWT profile with Node's built-in HMAC and timing-safe signature comparison. It accepts only HS256, validates issuer, audience, token kind, issued-at time and ObjectId identifiers, and requires access expiry. Separate signing keys must be distinct and at least 32 bytes. There is no configurable algorithm or unsigned-token mode. Refresh tokens have unique random identifiers and no fixed JWT expiry: their validity comes from the server session's sliding 30-minute idle timeout. Their SHA-256 hashes, not raw values, are stored.

Each successful authenticated request advances `lastActivityAt` and `expiresAt`. Refresh atomically compares and replaces the stored token hash: only one of two concurrent refreshes succeeds. The losing request gets 401 and must not retry the consumed token. Clients should serialize refresh requests. MongoDB TTL is housekeeping; queries themselves reject expired/revoked sessions immediately.

Login failures use an atomic update pipeline. Five consecutive failures lock the account for 15 minutes, even if requests arrive concurrently. A correct password cannot bypass a live lock. Once the lock expires, a new failure starts at one; a successful login resets the counter. The lock response includes remaining seconds in its message.

Login, password changes and administrative writes use MongoDB transactions where multiple records must move together. A password change/reset revokes every device's sessions. Admin account/provider mutation, audit and notifications succeed or roll back together. Tests deliberately make audit logging fail to verify rollback.

## Profile, deactivation and integration boundaries

The self-deactivation query checks confirmed flight segments with future departures (including a future return segment) and confirmed hotel stays whose checkout is still ahead. It accepts existing string/ObjectId references in the other modules' original schemas. A user must cancel those bookings first. Pending, cancelled and past bookings do not block deactivation.

A-50 reserves `isHidden` for moderator decisions. Deactivation changes the account status; public content readers exclude DEACTIVATED authors. The existing itinerary search needed a narrow fix to exclude both historical string owner IDs and ObjectIds. An end-to-end test creates, publishes and then deactivates an author's itinerary to prove it disappears without touching `isHidden`.

Integration status as of 2026-11-20:
- **ACC-10.** The global `JwtAuthGuard` protects restricted actions. Guest checks include `notifications-auth.e2e-spec.ts`, `blog-posts.e2e-spec.ts` and `hotels-reviews.e2e-spec.ts`. The Milestone 2 login flow is described below.
- **ACC-11: Done.** Flight/hotel booking queries and private itinerary queries restrict access by owner. Admins use the combined booking list; airline and hotel moderator views enforce their assigned provider. Existing coverage includes `flight-bookings.e2e-spec.ts`, `hotel-bookings.e2e-spec.ts`, `flight-booking-moderator.e2e-spec.ts`, `itineraries.e2e-spec.ts` and `accounts.e2e-spec.ts`.
- **ACC-12: Done.** Member 8's public post queries exclude deactivated authors and comments display `Deleted user`; Member 5's review responses also display `Deleted user`. Existing coverage includes `blog-posts.e2e-spec.ts`, `blog-discovery.e2e-spec.ts`, `hotels-reviews.e2e-spec.ts` and the account deactivation tests.
- **ACC-15: Done.** Flight/hotel search filters inactive providers and both booking modules reject new holds for them. Existing confirmed bookings are preserved by the admin status change. Payment start and retry now refuse a hold whose hotel or airline was deactivated after the hold was made (409 `PROVIDER_INACTIVE`, A-63, added by the Team Leader in the payments module).
- Booking/payment owners must coordinate account eligibility checks with confirmation to prevent a new confirmation racing self-deactivation. Member 2 checks currently confirmed bookings; it does not take ownership of payment confirmation.
- Other modules' ObjectId property declarations should use `SchemaTypes.ObjectId` for `@Prop` metadata. Member 2 corrects its own Session/User fields; no Atlas migration or collection cleanup was run.

The provider-owned `setActive(id, isActive, session?)` methods retain the agreed two-argument contract and add an optional transaction session. They live in their owners' modules. The shared registry change only fixes a TypeScript return type for heterogeneous models. These supporting changes were explicitly authorized by Ziad in this session and remain separately reviewable.

## Validation performed

The 2026-11-20 paperwork update checked the merged source and existing test assertions; it did not rerun runtime tests or change application code. The results below describe the original implementation validation.

Node **26** was installed in a temporary runtime because the machine's default Node is 25. The lockfile was installed unchanged. Checks: TypeScript typecheck, Nest build, and the complete Jest suite: **12 suites, 157 tests passed**. Tests use `mongodb-memory-server` replica sets, never the shared Atlas database. The new account coverage includes concurrency, expiry, role/ownership failures, input rejection, rollback, public-content deactivation and all 18 Swagger operations. Expected simulated-audit/FX error logs are part of negative tests.

## Milestone 2 frontend

Guests opening a private page are redirected to login with the requested path and query in `returnTo`. The public login and registration pages use the shared React Hook Form and Zod helpers. Registration requires explicit consent and preserves the return URL through sign-in. Successful login updates the shared auth provider. A temporary password takes priority over a safe local return URL, followed by the role's home. API errors for lockout, suspension and deactivation appear on the form.

Private pages read the session through the shared server helpers. Profile updates send only editable fields to `PATCH /api/users/me`. Clearing the phone field sends `phone: null` to remove the saved number. A PATCH that omits `phone` keeps the existing number. Travellers can confirm self-deactivation, and the backend makes the final decision if a confirmed booking is upcoming. A successful password change revokes the sessions and requires a new login.

The admin layout and pages require the administrator role. The backend repeats the check for every operation. Directory, booking and audit filters live in the URL. The booking and audit date filters include the full last UTC day. Admins confirm suspension, password reset and provider deactivation, and a successful action refreshes the displayed state.

On the Airlines tab, both admin pages request `GET /api/airlines?page=1&limit=20` for the first page. The moderator form shows airline names and can load more choices. The providers page shows each airline's name, status and available status action, with links to additional pages. The moderator form submits the selected provider's ID and derives the role from its type. The authenticated directory includes inactive airlines so admins can reactivate them. An empty directory shows an empty state, and a failed directory request shows the API error.

See [rendering decisions](../frontend/rendering.md) for all ten pages and the shared header.

### Browser verification

The four scenarios in `frontend/e2e/accounts-*.spec.ts` cover registration and sign-in, saving and clearing a phone number across reloads, and password changes. The two admin cases verify that hotel and airline moderators receive the selected provider assignment and must replace their temporary password. With Playwright Chromium installed, run the accounts scenarios from `frontend/` against the seeded in-memory backend.

```sh
npm run e2e -- accounts-
```

## Questions to prepare for evaluation

1. **Why keep a session document if there is a JWT?** JWT expiry alone cannot enforce immediate logout, suspension, password-reset revocation or a sliding idle timeout. Each request checks both.
2. **Why are refresh tokens hashed?** A database read should not reveal a directly reusable cookie. Refresh compares a digest and atomically rotates it.
3. **How do you prevent five parallel login failures being counted as one?** A database update pipeline increments and applies the lock in one atomic write; it does not read/increment/save in application memory.
4. **How are passwords stored?** With salted bcrypt at cost 12 using the team's common helper. Neither API responses nor audit entries contain passwords/hashes.
5. **Why does changing a password log out every device?** Every session for the user is revoked in the password-update transaction. Previously issued access JWTs fail the next session check.
6. **How are moderators restricted?** Their database account contains one matching provider assignment. The role guard and provider-assignment guard/helper enforce both role and exact provider identity.
7. **Why combine bookings before paginating?** Paginating each type independently produces incorrect ordering, totals and page sizes. `$unionWith` normalizes both types, then `$facet` computes the combined page and count.
8. **What happens if audit writing fails after suspension?** The transaction aborts, including status change, session revocations and notifications. A regression test verifies this behaviour.
