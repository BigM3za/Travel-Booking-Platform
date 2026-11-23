# Milestone 1 audit (before Milestone 2 planning)

- **Date:** 2026-11-23
- **Audited:** `develop` at `8eb2288`. Its tree is identical to `main` at `e4fde73`.
- **By:** Member 1 (Team Leader), with Claude Code
- **Scope:** git state, build health, every mandatory requirement checked against code and tests, Swagger, frontend readiness and docs.
- **What was not done:** no code was changed, no member PR or branch was touched, and the seed was not run. Atlas was never contacted: every run used `mongodb-memory-server`. `backend/.env` was not read.

Status words used in section 3:

- **Done:** the code meets the Excel acceptance criteria and a test covers it.
- **Partial:** part of the Excel text is not met.
- **Missing:** no implementation.
- **Broken:** the implementation exists but fails.

**Result in one line:** the backend builds, all 605 tests pass, and all 122 work-plan endpoints exist. Of 98 backend-mandatory requirements, 95 are Done and 3 are Partial (PAY-03, GEN-01, GEN-05); none are Missing or Broken. Two backend issues block parts of the frontend: the auth cookie path, and missing list endpoints for dashboards.

---

## 1. Git state

### main, develop and the tag

| Check | Result |
|---|---|
| develop merged into main | Yes. `main` = `e4fde73` (PR #55, "release: Milestone 1 backend (final)", 2026-11-20 16:23 +0200). `git diff origin/develop origin/main` is empty; main is only ahead by that merge commit. |
| `milestone-1` tag on GitHub | **Points at the wrong commit.** The remote tag (annotated `a1651cb`) points at `3caffca` = PR #47, the first release merge (20 Nov, 16:02 +0200). It misses PRs #48–#55: itinerary moderation, the GEN-02 Swagger fixes, the live Stripe check docs and the final traceability. |
| `milestone-1` tag locally | Re-created on `e4fde73` ("Milestone 1 final", tagged 21 Nov 03:49 +0200) but **never pushed**. `git fetch --tags` reports `! [rejected] milestone-1 (would clobber existing tag)`. |
| Action | Decide which commit is the graded release. If it is `e4fde73`, run `git push --force origin milestone-1` (Member 1 only). Otherwise, tag the final state as `milestone-1.1`. |

### Pull requests

- **Open PRs: none.** 55 PRs in total: 54 merged, 1 closed.
  - #46 (EyadNada, itinerary moderation) was closed and adopted by the leader in #48, with conflicts resolved.
- **Reviews:** all 34 PRs by members have a leader review or comment. 33 PRs have a formal GitHub review, the latest on each being `APPROVED`.
  - The one exception is #35 (Member 3, ITN-26). Its last review is `CHANGES_REQUESTED` (19 Nov). The leader merged it with develop and landed it through #41 on 20 Nov.

### Branches with commits not in develop

| Branch | Where | Commits | Content | Action |
|---|---|---|---|---|
| `fix/test-app-stop-cron-jobs` | local only (Member 1) | 1 (`d618b45`) | Stops `@Cron` jobs in the e2e test app so jobs don't race tests. | Push and open a small PR, or drop it. The suite passes without it today. |
| `origin/feature/GEN-09-10-itinerary-moderation` | remote (Member 7) | 1 merge commit | Branch of closed PR #46, already adopted via #48. | Delete after Member 7 confirms. |
| `origin/feature/HTL-21-refund-preview` | remote (Member 6) | 1 (`a015e06`) | Patch-identical to `07c37fc`, already in develop (`git cherry` shows `-`). | Delete. |
| `origin/feature/ITN-26-itinerary-flights`, `origin/feature/requirements-analysis`, `origin/mekabaty(member-8-)` | remote | 0 | Fully merged. | Delete. |

### Contributions since 30 Oct

Counts are non-merge commits on develop, 30 Oct–20 Nov. Lines are additions under `backend/src` and `backend/test`. PRs are the merged ones each person authored.

| Member | Person (git identities) | Commits | Lines + | Merged PRs | Active |
|---|---|---|---|---|---|
| 1 | Mazen Osama (`Mazen`, `BigM3za`) | 64 | 7,814 | 21 (#1–4, 7, 8, 36, 37, 41–45, 47–51, 53–55; 3 of them are release merges: #47, #51, #55) | 30 Oct – 20 Nov |
| 2 | Ziad Abdou (`Ziad Abdou`, GitHub `ziadMohamed16006210`) | 6 | 2,022 | 4 (#10, 11, 12, 38) | 7 – 20 Nov |
| 3 | Mohamed Sayed (`mohamedsayed16009603` **and** `Mohamed sayed <…student.giu-uni.de>`) | 18 + 7 = 25 | 4,381 | 4 (#13, 14, 33, 35) | 8 – 19 Nov |
| 4 | Mohamed Nasr (`MohamedAhmedNasr`) | 40 | 4,524 | 7 (#6, 9, 15, 16, 22, 25, 26) | 31 Oct – 16 Nov |
| 5 | Eyad Alsayed (`Eyaaaaad`) | 28 | 5,612 | 7 (#27–30, 32, 34, 39) | 16 – 20 Nov |
| 6 | Mohamed Reyad Mohamed (`MidoReyad`) | 11 | 2,300 | 6 (#17, 23, 24, 31, 40, 52) | 12 – 20 Nov |
| 7 | Eyad (`EyadNada`) | 10 | 3,620 | **1** (#5); #46 closed, adopted in #48 | 1 – 20 Nov |
| 8 | Mekabaty (`mohamedmekabaty`) | 16 | 3,734 | 4 (#18–21) | 12 – 15 Nov |

Points to raise at the next check-in:

- **Member 7 has 1 merged PR.** The work plan asks for at least 3. Their final itinerary fixes (ITN-25/26 ids, moderation) landed through leader PRs #41–#43 and #48. In Milestone 2, Member 7 should own their changes in their own PRs.
- **Member 2 has 6 commits in total**, 2,022 lines, mostly in PR #12. Milestone 2 needs smaller, more frequent commits.
- **Members 5 and 8 committed within a few days.** Member 5's 28 commits all fall on 16–20 Nov; Member 8's 16 fall on 12–15 Nov. The PDF grades Git history "throughout the project", so start earlier in Milestone 2.
- **Member 3 commits under two emails.** They should set one `user.email` so GitHub credits all their work.

### AI logs

- `AI_PROMPTS.txt` **was** assembled from `docs/ai-logs/`. It is byte-identical to what `scripts/combine_ai_logs.py` produces today: 71 entries, 8 sections.
- `python scripts/combine_ai_logs.py --check` reports no problems.
- **Every member has an AI log.**

| Member | Log | Entries | Range |
|---|---|---|---|
| 1 | `mazen-osama.txt` | 13 | 30 Oct – 20 Nov |
| 2 | `ziad-abdou.txt` | 4 | 7 – 20 Nov |
| 3 | `mohamed-sayed.txt` | 14 | 7 – 19 Nov |
| 4 | `mohamed-nasr.txt` | 14 | 31 Oct – 16 Nov |
| 5 | `eyad-alsayed.txt` | 7 | 16 – 20 Nov |
| 6 | `mohamed-reyad-mohamed.txt` | 9 | 11 – 20 Nov |
| 7 | `eyad.txt` | 4 | 1 – 20 Nov |
| 8 | `mekabaty.txt` | 6 | 12 – 15 Nov (`Student:` is "mekabaty", not a full name) |

### Repo hygiene

- `docs/requirements/scripts/__pycache__/parse_excel.cpython-311.pyc` is committed. Remove it and add `__pycache__/` to `.gitignore`.

---

## 2. Build health (latest develop, `backend/`)

| Step | Result |
|---|---|
| `npm ci` | OK (exit 0). Node 26.13.0, npm 11.20.0. The first run downloads the MongoDB 8.2.6 binary for `mongodb-memory-server` (~650 MB). |
| `npm audit` | Production dependencies: **0 vulnerabilities**. With dev dependencies: 19 moderate, all in the Jest / `@nestjs/cli` toolchain (`glob`, `minimatch`, `test-exclude`). They don't reach runtime. |
| `npm run typecheck` | OK, 0 errors (covers `src` and `test`). |
| `npm run build` | OK. |
| `npm test` | **48 suites, 605 tests, all passed** (73 s). The ERROR and WARN lines in the output come from tests that simulate failures on purpose: Stripe unreachable, audit failure, FX API down. |
| App boot | The real `AppModule` booted on an in-memory replica set and served `/api/docs-json` with 122 operations. Starting against Atlas was not attempted, by rule. |

**Failures: none.**

---

## 3. Requirements coverage (every mandatory row)

### How each row was checked

- I read the code behind each row and matched its tests. A test counts if the requirement ID is named in it, or, for HTL-17 and HTL-21, if the test name matches the behaviour.
- I added two checks that the existing tests don't do:
  - **Guard matrix.** A scratch spec, kept outside the repo, booted the app with the **real** auth guard. It logged in a real USER, ADMIN, AIRLINE_MODERATOR and HOTEL_MODERATOR, then called all 118 operations that don't change the session as each of them and as a guest.
    - All 97 non-public operations answered **401** to the guest.
    - Wrong roles got 403, or a 400/404 when validation or the lookup ran first.
    - **No operation returned a 5xx.**
    - This matters because 31 of the 37 e2e files use `fakeAuth`, which bypasses the guard.
  - **OpenAPI review** (section 4).

### Focus areas

| Area | Finding |
|---|---|
| Member 2 guards on private endpoints | Global `JwtAuthGuard` + `RolesGuard` + `ModeratorAssignmentGuard` (`APP_GUARD`, `accounts.module.ts:47`). Account status is checked on every request (`auth.service.ts` `authenticate` → `assertActive`). Ownership returns 404 through owner filters. Moderators are checked against their one assignment: `assertModeratorAssignment` for flights and airlines, `@AssignedProvider` for hotels and rooms. **Exception:** Member 7's itinerary controllers have no `@Roles`; a `requireTraveller()` helper inside each handler does the job. It works (A-56), but non-travellers sometimes get 400/404 before 403. |
| Seat holds (FLT-22) | One atomic `findOneAndUpdate` with `seatsAvailable >= n` + `$inc` (`flights/cabin-inventory.service.ts:16`), inside a transaction for round trips. 10-minute expiry with an `@Cron` job each minute plus a check on access (`flight-bookings.service.ts:217, 390`). Concurrency test: **20 parallel requests for 5 seats → exactly 5 succeed** (`flight-booking-hold.e2e-spec.ts:99`). |
| Room holds (HTL-16/18) | One transaction claims every room-night; a unique `{roomId, date}` index on `room_nights` is the final arbiter, and the whole transaction rolls back on conflict. Expiry job plus check on access, both releasing `HELD` nights. **Weak spot:** the concurrency test races only 2 requests for 1 room (`hotel-bookings.e2e-spec.ts:69`). Add an N-for-fewer test. |
| Payments and webhook (PAY-01/02/04, HTL-17) | Server-priced USD PaymentIntent, `confirm=true` with a `pm_…` id (Swagger-friendly: `pm_card_visa`, `pm_card_chargeDeclined`). Policy acceptance is required first and stored with a timestamp and a policy copy. Webhook: HMAC-SHA256 over the **raw body**, 300 s tolerance, timing-safe compare (`payments.service.ts:454`). Duplicate delivery and amount/currency mismatch are rejected. A late success after expiry is refunded in full. Live test mode was verified on 20 Nov (PR #52). |
| Refunds (PAY-03, FLT-26, HTL-21, FLT-06) | Two-step quote → confirm for both booking types. Refunds go through the Stripe Refunds API with Pending/Refunded/Failed, `refund.updated` webhook and notifications. **Gap:** the refund status is not shown on the booking details (see PAY-03 below). **Risk:** `createFlightCancellationRefund` calls `notify()` without the transaction session (`payments.service.ts:199`), so an aborted or retried transaction can leave an orphan or duplicate "Refund requested" notification. Hotel cancellation passes the session correctly. |
| Notification triggers (GEN-01) | Sent for: account suspended/reactivated, provider deactivated/reactivated, flight schedule change, flight cancelled, booking confirmed (both types), hotel cancelled, payment failed, refund created and status changed. **Missing:** a traveller's own flight cancellation with 0% refund sends nothing. |
| Audit logging (GEN-07) | 17 actions, written by their owners in the same transaction as the change: accounts, providers, moderation, flight cancel, hotel and rooms. `POST /api/airlines` is not audited while `POST /api/hotels` is (consistency only). |
| Uploads (GEN-08) | `FileInterceptor` with a 5 MB limit, 1 file. Type checked by **magic bytes** (JPG `FF D8 FF`, PNG signature). Count limits: 5 per post, activity or hotel; 1 airline logo. Stored under `UPLOAD_DIR` and served at `/uploads/<file>` (outside `/api`) with `Cross-Origin-Resource-Policy: cross-origin`. |
| Airport time zones (GEN-06, FLT-03/11/30) | Airports and cities carry IANA zones from the seed. Flights are stored in UTC; responses add `departureLocal`/`arrivalLocal` plus the zone. Search uses the departure airport's local date. E-tickets show local and UTC. Hotels use the city zone for "today", check-in and checkout. |
| Pagination (GEN-05) | One shared `ListQueryDto` (page 1, limit 10, max 50, `sort` allow-list) and the envelope `{items, page, limit, total, totalPages}`. Every list endpoint uses it **except** `GET /api/hotels/:id/rooms/available`. Flight search returns an object holding paged outbound/return results. |

### Per-requirement table

95 Done (including HTL-18, whose concurrency test is weak) · 3 Partial · 0 Missing · 0 Broken · 6 Milestone 2 (UI-only).

| ID | Owner | Audit status | Evidence (endpoint · tests) | Notes |
|---|---|---|---|---|
| ACC-01 | Member 2 | Done | POST /api/auth/register · `accounts, seed` |  |
| ACC-04 | Member 2 | Done | POST /api/auth/login, GET /api/auth/me · `accounts` |  |
| ACC-05 | Member 2 | Done | POST /api/auth/login · `accounts` |  |
| ACC-06 | Member 2 | Done | POST /api/auth/logout; POST /api/auth/refresh (confirmed) · `accounts` |  |
| ACC-07a | Member 2 | Done | POST /api/admin/users/:id/reset-password · `accounts` |  |
| ACC-08 | Member 2 | Done | PATCH /api/auth/change-password · `accounts` |  |
| ACC-09 | Member 2 | Done | GET /api/users/me, PATCH /api/users/me · `accounts` |  |
| ACC-10 | Member 2 | Done | All protected endpoints (401 for guests) · `accounts, notifications-auth` | Re-verified in this audit with the real guard: all 97 probed non-public operations answer 401 to a guest (logout, refresh, change-password and DELETE /users/me were left out of the probe because they change the session). |
| ACC-11 | Member 2 (guards, ownership helper); Members 4, 6, 7 apply them | Done | All booking and private itinerary endpoints · `accounts, itineraries, notifications` | Owner filters return 404 for others; moderators are checked against their one assignment. Re-verified with the guard matrix. |
| ACC-12 | Member 2 | Done | DELETE /api/users/me · `accounts, hotels-reviews` |  |
| ACC-13 | Member 2 | Done | POST /api/admin/moderators · `accounts, seed` |  |
| ACC-14 | Member 2 | Done | GET /api/admin/accounts · `accounts` |  |
| ACC-15 | Member 2 | Done | PATCH /api/admin/accounts/:id/suspend, PATCH /api/admin/accounts/:id/reactivate; PATCH /api/admin/providers… · `accounts, flights-details, flights-search, payments` |  |
| ACC-16 | Member 2 | Done | PATCH /api/admin/accounts/:id/suspend, PATCH /api/admin/accounts/:id/reactivate · `accounts` |  |
| ACC-17 | Member 2 | Done | GET /api/admin/bookings · `accounts` |  |
| ACC-18 | Member 1 | Done | None (seed script) · `seed` |  |
| FLT-01 | Member 3 | Done | POST /api/airlines, GET /api/airlines/:id, PATCH /api/airlines/:id; POST /api/airlines/:id/logo (confirmed) · `airlines, airlines-logo` |  |
| FLT-02 | Member 3 (endpoint, confirmed) + Member 1 (seed, confirmed) | Done | GET /api/airports · `airports, flights-create, seed` |  |
| FLT-03 | Member 3 | Done | POST /api/flights · `flights-create, flights-update` |  |
| FLT-04 | Member 3 | Done | POST /api/flights/:id/cabins, PATCH /api/flights/:id/cabins/:cabinId · `flights-cabins` |  |
| FLT-05 | Member 3 | Done | PATCH /api/flights/:id, PATCH /api/flights/:id/cabins/:cabinId · `cabin-inventory, flights-cabins, flights-update` |  |
| FLT-06 | Member 3 (with Members 4 and 6 for refunds) | Done | POST /api/flights/:id/cancel · `flights-cancel` |  |
| FLT-08 | Member 3 | Done | PUT /api/airlines/:id/baggage-policy · `airlines, flights-details` |  |
| FLT-09 | Member 3 | Done | PUT /api/airlines/:id/cancellation-policy · `airlines, flights-details` |  |
| FLT-11 | Member 3 | Done | GET /api/flights/search, GET /api/airports · `flights-search` |  |
| FLT-12 | Member 3 (search); Member 4 (booking rules, confirmed split) | Done | GET /api/flights/search; POST /api/flight-bookings/hold, POST /api/flight-bookings · `flights-search, itinerary-flights, rules` |  |
| FLT-15 | Member 3 | Done | GET /api/flights/search · `flights-search` |  |
| FLT-17 | Member 3 | Done | GET /api/flights/:id · `flights-details` |  |
| FLT-19 | Member 4 | Done | POST /api/flight-bookings/hold; POST /api/flight-bookings · `flight-booking-passengers, flight-booking.dto, rules` |  |
| FLT-21 | Member 4 | Done | GET /api/flight-bookings/:id (summary before payment) · `flight-booking-passengers, flight-bookings` |  |
| FLT-22 | Member 4 | Done | POST /api/flight-bookings/hold · `cabin-inventory, flight-booking-hold, flight-booking.dto` |  |
| FLT-23 | Member 4 (+ Member 6 payment flow) | Done | GET /api/flight-bookings/:id/e-ticket; confirmed via POST /api/payments/webhook · `cabin-inventory, flight-booking-actions` |  |
| FLT-25 | Member 4 | Done | GET /api/flight-bookings, GET /api/flight-bookings/:id · `flight-bookings` |  |
| FLT-26 | Member 4 | Done | POST /api/flight-bookings/:id/cancel · `cabin-inventory, flight-booking-actions, rules` |  |
| FLT-29 | Member 4 | Done | GET /api/flights/:id/bookings, GET /api/flights/:id/passengers/export · `flight-booking-moderator, flight-booking.dto` |  |
| FLT-30 | Member 3 | Done | GET /api/flights/:id, GET /api/flights/search, PATCH /api/flights/:id (status rules) · `cabin-inventory, flight-status, flights-details, flights-search, flights-update` |  |
| HTL-01 | Member 5 | Done | POST /api/hotels, PATCH /api/hotels/:id; POST /api/hotels/:id/images, DELETE /api/hotels/:id/images/:imageI… · `hotels-profile` |  |
| HTL-02 | Member 5 | Done | GET /api/hotels/:id · `hotels-profile, hotels-reviews, hotels-search` |  |
| HTL-03 | Member 5 | Done | POST /api/hotels/:id/rooms · `hotels-profile` |  |
| HTL-04 | Member 5 | Done | POST /api/hotels/:id/rooms/:roomId/availability · `hotels-availability` |  |
| HTL-05 | Member 5 | Done | PATCH /api/hotels/:id/rooms/:roomId, PATCH /api/hotels/:id/rooms/:roomId/availability · `hotels-availability, hotels-profile` |  |
| HTL-06 | Member 5 | Done | PATCH /api/hotels/:id/rooms/:roomId/availability, PATCH /api/hotels/:id/rooms/:roomId, DELETE /api/hotels/:… · `hotels-availability` |  |
| HTL-08 | Member 5 | Done | GET /api/hotels/:id/availability · `hotels-availability` |  |
| HTL-09 | Member 5 | Done | PUT /api/hotels/:id/policies · `hotels-profile` |  |
| HTL-10 | Member 5 | Done | PUT /api/hotels/:id/policies · `hotels-profile` |  |
| HTL-11 | Member 5 | Done | GET /api/hotels/search · `hotels-search` |  |
| HTL-12 | Member 5 | Done | GET /api/hotels/search · `hotels-search` |  |
| HTL-15 | Member 5 | Done | GET /api/hotels/:id/rooms/available · `hotels-search` |  |
| HTL-16 | Member 6 | Done | POST /api/hotel-bookings · `hotel-bookings` |  |
| HTL-17 | Member 6 | Done | POST /api/payments/webhook, GET /api/hotel-bookings/:id · `payments` | Signed-webhook confirmation, HB- reference and notification are tested (`payments`: "confirms only on a signed webhook..."). Swagger has **no response schema** for `POST/GET /api/hotel-bookings`, `GET /api/hotel-bookings/:id` and `GET /api/hotels/:id/reservations`. |
| HTL-18 | Member 6 | Done (weak test) | POST /api/hotel-bookings · `hotel-bookings` | Transaction plus a unique `{roomId, date}` index on `room_nights`; expiry job plus check on access. The concurrency test only races **2** requests for 1 room. CLAUDE.md asks for N parallel requests against fewer units. |
| HTL-20 | Member 6 | Done | GET /api/hotel-bookings, GET /api/hotel-bookings/:id · `hotel-bookings` |  |
| HTL-21 | Member 6 | Done | POST /api/hotel-bookings/:id/cancel · `payments` |  |
| HTL-22 | Member 6 | Done | GET /api/hotels/:id/reservations · `hotel-bookings` |  |
| HTL-23 | Member 5 (reviews); Member 6 (Completed transition) | Done | POST /api/hotel-bookings/:id/review, PATCH /api/reviews/:id, DELETE /api/reviews/:id · `hotel-bookings, hotels-reviews` |  |
| HTL-24 | Member 5 | Done | GET /api/hotels/:id/reviews · `hotels-reviews` |  |
| PAY-01 | Member 6 | Done | POST /api/payments, POST /api/payments/:id/retry, GET /api/payments/:id, POST /api/payments/webhook · `payments` |  |
| PAY-02 | Member 6 | Done | GET /api/bookings/:type/:id/policies, POST /api/bookings/:type/:id/accept-policies · `payments` |  |
| PAY-03 | Member 6 | **Partial** | GET /api/refunds/:id (+ refund created by the cancel endpoints) · `payments` | Refunds go through Stripe, are stored with Pending/Refunded/Failed and notify the user, but the Excel also says the status is shown "on the booking details". Neither `GET /api/flight-bookings/:id` nor `GET /api/hotel-bookings/:id` returns any refund or payment data; only `GET /api/refunds/:id` does, and the booking gives no refund id. |
| PAY-04 | Member 6, with Member 1 (config) | Done | All price, payment and refund fields · `payments` |  |
| ITN-01 | Member 7 | Done | POST /api/itineraries, PATCH /api/itineraries/:id, DELETE /api/itineraries/:id · `itineraries, itinerary-api-ids` | Role check is a helper inside the handlers (`requireTraveller`), not `@Roles`. Non-travellers get 400/404 before 403 on some routes. |
| ITN-03 | Member 7 | Done | GET /api/itineraries, GET /api/itineraries/:id · `itineraries` |  |
| ITN-05 | Member 7 | Done | POST /api/itineraries/:id/days, PATCH /api/itineraries/:id/days/:dayId · `itineraries` |  |
| ITN-07 | Member 7 | Done | DELETE /api/itineraries/:id/days/:dayId · `itineraries` |  |
| ITN-08 | Member 7 | Done | PATCH /api/itineraries/:id/days/reorder · `itineraries` |  |
| ITN-09 | Member 7 | Done | POST /api/itineraries/:id/days, GET /api/itineraries/:id, GET /api/itineraries/:id/budget-summary · `itineraries` |  |
| ITN-10 | Member 7 | Done | POST /api/itineraries/:id/days/:dayId/activities, PATCH /api/activities/:id, DELETE /api/activities/:id · `itineraries` |  |
| ITN-12 | Member 7 (+ Member 1 upload validation) | Done | POST /api/activities/:id/images, DELETE /api/activities/:id/images/:imageId · `itineraries` |  |
| ITN-14 | Member 7 | Done | POST /api/itineraries/:id/days/:dayId/budgets, PATCH /api/budgets/:id, DELETE /api/budgets/:id, GET /api/it… · `itineraries` |  |
| ITN-16 | Member 7 | Done | POST /api/itineraries/:id/transport-costs, PATCH /api/transport-costs/:id, DELETE /api/transport-costs/:id · `itineraries` |  |
| ITN-18 | Member 7 (+ Member 1 ExchangeRatesService) | Done | GET /api/itineraries/:id/budget-summary · `exchange-rates, itineraries` |  |
| ITN-20 | Member 7 | Done | PATCH /api/itineraries/:id · `itineraries` |  |
| ITN-21 | Member 7 | Done | GET /api/itineraries/public/search, GET /api/itineraries/public/:id, POST /api/itineraries/:id/clone · `itineraries` |  |
| ITN-25 | Member 5 | Done | GET /api/itineraries/:id/hotels · `hotels-search, itinerary-api-ids` |  |
| ITN-26 | Member 3 | Done | GET /api/itineraries/:id/flights · `itinerary-api-ids, itinerary-flights` |  |
| BLG-01 | Member 8 | Done | POST /api/posts · `blog-posts` |  |
| BLG-02 | Member 8 | Done | GET /api/posts, GET /api/posts/:id · `blog-posts` |  |
| BLG-03 | Member 8 | Done | GET /api/posts/mine · `blog-posts` |  |
| BLG-04 | Member 8 | Done | PATCH /api/posts/:id, DELETE /api/posts/:id · `blog-posts` |  |
| BLG-05 | Member 8 | Done | POST /api/posts/:id/comments · `blog-comments-likes` |  |
| BLG-06 | Member 8 | Done | POST /api/posts/:id/like, DELETE /api/posts/:id/like · `blog-comments-likes` |  |
| BLG-07 | Member 8 | Done | PATCH /api/comments/:id, DELETE /api/comments/:id · `blog-comments-likes` |  |
| BLG-08 | Member 8 | Done | POST /api/posts, PATCH /api/posts/:id, GET /api/tags/:tag/posts · `blog-discovery, blog-posts` |  |
| BLG-09 | Member 8 | Done | GET /api/posts (search) · `blog-discovery` |  |
| BLG-10 | Member 8 (+ Member 1 upload validation) | Done | POST /api/posts/:id/images, DELETE /api/posts/:id/images/:imageId · `blog-discovery` |  |
| BLG-12 | Member 8 | Done | GET /api/authors/:id · `blog-discovery` |  |
| GEN-01 | Member 1 | **Partial** | GET /api/notifications, PATCH /api/notifications/:id/read (unread count included) · `notifications, notifications-auth` | Service, list, unread count and mark-as-read work. A traveller cancelling their own flight booking (FLT-26) gets no notification when the refund is 0%: Member 4 only triggers `REFUND_CREATED` when the amount is above 0. Hotel cancellation always sends `BOOKING_CANCELLED`. |
| GEN-02 | Member 1, every member's DTOs | Done | All endpoints (global ValidationPipe and error shape) · `airports, flights-cabins, flights-create, flights-search, flights-update, reference-data, robustness, swagger-entry` |  |
| GEN-03 | All (Milestone 2) | Milestone 2 | None · `—` | UI-only; backend part (field errors, empty envelopes) is covered by GEN-02/GEN-05. |
| GEN-04 | All (Milestone 2) | Milestone 2 | None (lists return an empty envelope) · `airports, flights-search, reference-data` | UI-only; backend part (field errors, empty envelopes) is covered by GEN-02/GEN-05. |
| GEN-05 | Member 1, every member's lists | **Partial** | Every list endpoint (shared pagination DTO) · `airports, flight-booking.dto, flights-search, hotel-bookings, reference-data` | Every list uses the shared envelope except `GET /api/hotels/:id/rooms/available` (HTL-15), which returns all free rooms unpaginated. Already flagged in traceability as "Member 5 to fix". |
| GEN-06 | Member 3; Member 4 for booking and e-ticket views | Done | GET /api/flights/:id, GET /api/flights/search, booking responses · `flight-bookings.service, flights-details, flights-search` |  |
| GEN-07 | Member 1 (AuditLogService); Member 2 (endpoint); Members 2 and 8 wr… | Done | GET /api/admin/audit-logs · `accounts, audit-log, hotels-audit, moderation` | All 17 audit actions are written. Note: `POST /api/airlines` (admin) writes no audit entry while `POST /api/hotels` writes `HOTEL_CREATED`. The Excel only names suspensions and deletions, so this is consistency, not a gap. |
| GEN-08 | Member 1 (upload validation service); Members 3, 5, 7, 8 (their end… | Done | POST /api/activities/:id/images, POST /api/posts/:id/images, POST /api/hotels/:id/images (confirmed), POST … · `airlines-logo, hotels-profile, itineraries, uploads` |  |
| GEN-09 | Member 8 | Done | POST /api/reports, GET /api/admin/reports · `hotels-reviews, itinerary-moderation, moderation` |  |
| GEN-10 | Member 8 (with Members 5 and 7 for reviews and itineraries) | Done | GET /api/admin/reports, PATCH /api/admin/reports/:id, DELETE /api/admin/content/:type/:id; PATCH /api/admin… · `blog-posts, hotels-reviews, itinerary-moderation, moderation` |  |
| GEN-11 | Member 6, with Member 4 | Done | Flight and hotel booking endpoints, payment webhook · `flight-booking-completion, rules` |  |
| GEN-12 | Member 1 | Done | Seed script; GET /api/countries, GET /api/cities?countryCode=, GET /api/currencies, GET /api/attractions?ci… · `reference-data, seed` |  |
| GEN-13 | Member 1 + every member; Member 2 for password hashing | Done | All endpoints · `robustness` |  |
| ACC-19 | Member 2 | Done | All authenticated endpoints, GET /api/auth/me · `accounts, token.service` | httpOnly, SameSite=Lax, Secure only in production; tokens never in a body. Cookie `Path=/api` blocks Next.js server rendering of private pages (see section 5). |
| GEN-14 | All (Milestone 2) | Milestone 2 | None · `—` | UI-only; backend part (field errors, empty envelopes) is covered by GEN-02/GEN-05. |
| GEN-15 | All (Milestone 2) | Milestone 2 | None · `—` | UI-only; backend part (field errors, empty envelopes) is covered by GEN-02/GEN-05. |
| GEN-16 | All (Milestone 2) | Milestone 2 | None (backend provides clear error messages) · `—` | UI-only; backend part (field errors, empty envelopes) is covered by GEN-02/GEN-05. |
| GEN-17 | All (Milestone 2) | Milestone 2 | None · `—` | UI-only; backend part (field errors, empty envelopes) is covered by GEN-02/GEN-05. |

---

## 4. Swagger (generated OpenAPI)

**122 operations under 21 tags.**

- Every operation has a summary starting with an Excel requirement ID.
- Every operation documents both a success response and at least one error response.
- Cookie auth (`access_token`) is declared.
- Swagger UI is at `/api/docs`; the JSON is at `/api/docs-json`.

### Endpoints by tag

| Tag | # | Operations |
|---|---|---|
| Accounts | 9 | POST /auth/register · POST /auth/login · POST /auth/refresh · POST /auth/logout · GET /auth/me · PATCH /auth/change-password · GET, PATCH, DELETE /users/me |
| Administration | 9 | POST /admin/moderators · GET /admin/accounts · PATCH /admin/accounts/{id}/suspend, /reactivate · POST /admin/users/{id}/reset-password · PATCH /admin/providers/{type}/{id}/deactivate, /reactivate · GET /admin/bookings · GET /admin/audit-logs |
| Admin: Moderation | 4 | GET /admin/reports · PATCH /admin/reports/{id} · PATCH /admin/content/{type}/{id}/hide · DELETE /admin/content/{type}/{id} |
| Reports | 1 | POST /reports |
| Airlines | 6 | POST /airlines · GET, PATCH /airlines/{id} · POST /airlines/{id}/logo · PUT /airlines/{id}/baggage-policy · PUT /airlines/{id}/cancellation-policy |
| Airports | 1 | GET /airports |
| Flights | 7 | POST /flights · GET /flights/search · GET, PATCH /flights/{id} · POST /flights/{id}/cancel · POST /flights/{id}/cabins · PATCH /flights/{id}/cabins/{cabinId} |
| Flight bookings | 8 | POST /flight-bookings/hold · POST, GET /flight-bookings · GET /flight-bookings/{id} · POST /flight-bookings/{id}/cancel · GET /flight-bookings/{id}/e-ticket · GET /flights/{id}/bookings · GET /flights/{id}/passengers/export |
| Hotels | 10 | POST /hotels · GET /hotels/search · GET, PATCH /hotels/{id} · POST /hotels/{id}/images · DELETE /hotels/{id}/images/{imageId} · PUT /hotels/{id}/policies · GET /hotels/{id}/availability · GET /hotels/{id}/rooms/available · GET /hotels/{id}/reviews |
| Hotel rooms | 5 | POST /hotels/{id}/rooms · PATCH, DELETE /hotels/{id}/rooms/{roomId} · POST, PATCH /hotels/{id}/rooms/{roomId}/availability |
| Hotel reviews | 3 | POST /hotel-bookings/{id}/review · PATCH, DELETE /reviews/{id} |
| Hotel bookings | 5 | POST, GET /hotel-bookings · GET /hotel-bookings/{id} · POST /hotel-bookings/{id}/cancel · GET /hotels/{id}/reservations |
| Payments | 7 | GET /bookings/{type}/{id}/policies · POST /bookings/{type}/{id}/accept-policies · POST /payments · POST /payments/{id}/retry · GET /payments/{id} · POST /payments/webhook · GET /refunds/{id} |
| Itineraries | 26 | POST, GET /itineraries · GET /itineraries/public/search · GET /itineraries/public/{id} · GET, PATCH, DELETE /itineraries/{id} · GET /itineraries/{id}/budget-summary · POST /itineraries/{id}/clone · POST /itineraries/{id}/days · PATCH /itineraries/{id}/days/reorder · PATCH, DELETE /itineraries/{id}/days/{dayId} · POST …/days/{dayId}/activities · POST …/days/{dayId}/budgets · POST /itineraries/{id}/transport-costs · GET /itineraries/{id}/flights · GET /itineraries/{id}/hotels · PATCH, DELETE /activities/{id} · POST /activities/{id}/images · DELETE /activities/{id}/images/{imageId} · PATCH, DELETE /budgets/{id} · PATCH, DELETE /transport-costs/{id} |
| Blog: Posts | 8 | POST, GET /posts · GET /posts/mine · GET, PATCH, DELETE /posts/{id} · POST /posts/{id}/images · DELETE /posts/{id}/images/{imageId} |
| Blog: Comments | 3 | POST /posts/{id}/comments · PATCH, DELETE /comments/{id} |
| Blog: Likes | 2 | POST, DELETE /posts/{id}/like |
| Blog: Tags | 1 | GET /tags/{tag}/posts |
| Blog: Authors | 1 | GET /authors/{id} |
| Notifications | 2 | GET /notifications (with `unreadCount`) · PATCH /notifications/{id}/read |
| Reference data | 4 | GET /countries · GET /cities · GET /currencies · GET /attractions |

(All paths have the `/api` prefix.)

### Compared with PDF section 8 and the work plan

- **Work plan:** all 122 endpoints for Members 1–8 exist with the same method and path. There are no extra endpoints outside the plan.
- **PDF section 8:** every mandatory endpoint exists. The only ones missing are the 9 **optional** ones, which is correct while bonuses are off:
  - `GET /auth/verify-email`, `POST /auth/forgot-password`, `POST /auth/reset-password`
  - `PATCH /flight-bookings/:id/change-flight`, `PATCH /flight-bookings/:id/seat`
  - `POST /reviews/:id/reply`
  - `POST /itineraries/:id/bookings`, `GET /itineraries/:id/pdf`
  - `PATCH /posts/:id/itinerary`
  
  (A `POST /api/posts/:id` row in the extracted PDF text is a column-layout artifact of the 8.9 table, not a real endpoint.)

### Swagger documentation gaps

- **Member 6:** `POST /hotel-bookings`, `GET /hotel-bookings`, `GET /hotel-bookings/{id}` and `GET /hotels/{id}/reservations` have a description but **no response schema**. CLAUDE.md requires documented response schemas, and Milestone 2 type generation needs them.
- **Id naming is mixed across response schemas.**
  - 45 schemas expose `_id`: lean Mongo documents such as reference data, flights, hotels, itineraries, posts and notifications.
  - 12 schemas expose `id`: accounts, booking views and payment attempts.

  Not a bug, but the frontend must normalise it (section 5).

---

## 5. Frontend readiness (what Next.js will rely on)

### Auth cookies (`backend/src/accounts/auth.controller.ts:15`)

| Cookie | Content | Flags |
|---|---|---|
| `access_token` | HS256 JWT, 15 min (`ACCESS_SECONDS`) | `httpOnly`, `SameSite=Lax`, `Secure` only when `NODE_ENV=production`, **`Path=/api`**, `Max-Age` 15 min |
| `refresh_token` | HS256 JWT; validity is the server-side session (30 min idle, sliding) | Same flags, session cookie (no `Max-Age`) |

- In development `Secure` is off, so the cookies work over `http://localhost`.
- **Origin check.** For every non-GET request with an `Origin` header, the guard requires the origin to be the API's own origin or listed in `CORS_ORIGINS`. Otherwise it answers 403 `ORIGIN_NOT_ALLOWED`. This includes login and refresh.

### CORS and ports

- `app.enableCors({ origin: CORS_ORIGINS, credentials: true })`. The default and `.env.example` value is `http://localhost:3001`.
- The API listens on `PORT=3000`, so **Next.js must run on 3001**, or `CORS_ORIGINS` must change.
- Server-side fetches from Next.js send no `Origin`, so they pass the check.

### Auth endpoints

| Endpoint | Behaviour | Response |
|---|---|---|
| `POST /api/auth/login` | Sets both cookies. 401 `INVALID_CREDENTIALS`, 403 `ACCOUNT_SUSPENDED` / `ACCOUNT_DEACTIVATED`, 423 lockout. If `mustChangePassword` is true, every route except `/auth/me` and `/auth/change-password` answers 403 `PASSWORD_CHANGE_REQUIRED`. | `AccountDto` `{ id, name, email, role, status, phone?, preferredCurrency, mustChangePassword, moderatorAssignment?: { providerType, providerId }, createdAt }` |
| `POST /api/auth/refresh` | Reads `refresh_token`, **rotates** it and issues a new access cookie. A second refresh with the same old token fails 401 `SESSION_EXPIRED` (tested: "permits only one simultaneous refresh"), so **the frontend must run only one refresh at a time and queue other requests behind it**. Refused while `mustChangePassword`. | `AccountDto` |
| `POST /api/auth/logout` | Idempotent. Revokes the session and clears both cookies, even with an expired access token. | `{ message: "Logged out" }` |
| `GET /api/auth/me` | Current account. 401 `INVALID_TOKEN` (no or expired access cookie) or `SESSION_EXPIRED` (revoked or idle session). | `AccountDto` |
| `PATCH /api/auth/change-password` | Revokes **all** sessions and clears the cookies, so the user must log in again. | `{ message }` |

Recommended client flow:

1. On a 401 `INVALID_TOKEN`, call `/auth/refresh` once and retry the request.
2. On `SESSION_EXPIRED`, call `/auth/logout` to clear stale cookies and send the user to login.
3. Note: when a still-present access cookie belongs to a revoked session, even **public** GETs answer 401. The guard only treats a request as a guest when no access cookie is sent.

### Error envelope (every error, `common/errors.ts`)

```json
{ "statusCode": 400, "error": "Bad Request", "code": "VALIDATION_FAILED", "message": "Validation failed",
  "details": [{ "field": "limit", "messages": ["limit must not be greater than 50"] }],
  "path": "/api/countries?limit=999", "timestamp": "2026-11-23T16:27:38.686Z" }
```

- `details[].field` is a dotted path, e.g. `passengers.0.fullName`. Map it onto form fields (GEN-02 and GEN-16 on the UI side).
- `code` is stable UPPER_SNAKE_CASE. Branch on it, not on `message`.

### Pagination envelope

```json
{ "items": [], "page": 1, "limit": 10, "total": 0, "totalPages": 0 }
```

- Query: `page` (≥ 1), `limit` (1–50, default 10), `sort` (`field` or `-field` from each endpoint's allow-list, else 400 `INVALID_SORT`).
- Empty lists return `items: []` (GEN-04).
- `GET /notifications` adds `unreadCount`.

### Images

- Upload responses return a **relative** `url` such as `/uploads/<random>.png`. It is served by the API origin, outside `/api` and without auth.
- The frontend must prefix the API origin and allow `http://localhost:3000/uploads/**` in `next.config` `images.remotePatterns`.

### Payments in the UI

- `POST /api/payments` takes a `paymentMethodId` (`pm_…`). The frontend needs Stripe.js plus a **publishable key** (a new frontend env var) to create one from a card element.
- The response includes `clientSecret` in case the payment needs extra customer action.
- Confirmation only happens through the webhook. Every demo machine needs `stripe listen --forward-to localhost:3000/api/payments/webhook` running, or bookings stay Pending Payment.

### Backend gaps that would block or hurt the frontend

| # | Gap | Blocks | Owner | Suggested fix |
|---|---|---|---|---|
| F1 | **Cookies have `Path=/api`.** The browser only sends them to `/api/*` URLs, so a Next.js page request (e.g. `localhost:3001/bookings`) carries no cookie. Server components and route handlers cannot see the session. The PDF recommends Dynamic SSR for booking pages, the private itinerary page, the blog editor and admin/moderator dashboards. | SSR of every private page | Member 2 (shared contract `docs/contracts/auth.md`) | Use `Path=/`. Also decide how the frontend reaches the API: a Next.js rewrite `/api/* → :3000` keeps it same-origin. For a deployed cross-site setup the cookies would need `SameSite=None; Secure`. |
| F2 | **No list of airlines or hotels.** There is `GET /airlines/{id}` and `GET /hotels/{id}`, and hotel search requires dates. The admin can't pick a provider to create a moderator for (`POST /admin/moderators` needs `providerId`), deactivate one, or see providers at all. | Admin "providers" and "create moderator" screens | Members 3 and 5 (endpoints), Member 2 (admin UI needs) | `GET /api/airlines` and `GET /api/hotels`, paginated, with search and `isActive` filter. Admins see inactive ones too. |
| F3 | **No "my flights" for airline moderators.** There is no list of an airline's flights; search only returns Scheduled flights on one date. | Airline moderator dashboard | Member 3 | `GET /api/airlines/{id}/flights` (assigned moderator), paginated, with status and date filters. |
| F4 | **Refund and payment not linked from the booking.** Booking details carry no refund status (PAY-03) and no payment id. After a page reload the UI can't call `POST /payments/{id}/retry`, because `POST /payments` then answers 409 `PAYMENT_RETRY_REQUIRED` without the id. | Booking detail page, payment retry | Member 6 (+ Member 4 for the flight detail view) | Add `payment: { id, status }` and `refunds: [{ id, amount, status }]` to both booking detail responses. |
| F5 | **Hotel booking responses are undocumented** in Swagger and return raw documents. | Typed client / codegen | Member 6 | Add response DTOs. |
| F6 | **Mixed `_id` / `id`.** | Every list and detail view | All (Member 1 decides) | Short term: the frontend normalises `_id` → `id` in its API client. Long term: one global `toJSON` / lean transform. Changing it now would break Swagger demos, so treat it as a Milestone 2 contract decision. |
| F7 | **`GET /hotels/{id}/rooms/available` is unpaginated** (GEN-05). | Large hotels | Member 5 | Use the shared envelope. |
| F8 | Nice to have: no "mark all notifications read"; flight cancellation with 0% refund sends no notification. | Notification bell UX | Members 1 and 4 | `PATCH /notifications/read-all`; add a `BOOKING_CANCELLED` notification in FLT-26. |

---

## 6. Docs

- **README.md** (134 lines) covers prerequisites, setup, env vars, run, tests, seeding, project map, docs, Git workflow and release.
  - It is backend-only.
  - For Milestone 2 it needs a `frontend/` section: setup, the 3000/3001 ports, `CORS_ORIGINS`, the Stripe publishable key, and `stripe listen` for demos.
  - Add `frontend/` variable names to the root `.env.example`.
- **`docs/explanations/`:** every member has one. None is missing.

| Member | File(s) | Has "how it works", design decisions and TA questions |
|---|---|---|
| 1 | `foundation.md` | Yes |
| 2 | `accounts.md` | Yes |
| 3 | `flights.md` | Yes |
| 4 | `flight-bookings.md` | Yes |
| 5 | `hotels.md` | Yes |
| 6 | `hotel-bookings.md`, `payments.md` | Yes (the shortest: 32 and 35 lines) |
| 7 | `itineraries.md` | Yes |
| 8 | `blog.md`, `moderation.md` | Yes |

- **AI logs:** every member has entries (section 1). None is missing.
- **Contracts** (`docs/contracts/`, 8 files) and per-module READMEs exist. `docs/contracts/auth.md` must be updated with the cookie-path decision (F1) before the frontend starts.
- **Assumptions:** 112 entries, no duplicate A-numbers.

---

## 7. Carry-over per member (Milestone 2)

### Member 1 (Team Leader)

| Done | Missing or broken |
|---|---|
| GEN-01 (service and endpoints), GEN-02, GEN-05 (shared part), GEN-07 (service), GEN-08 (service), GEN-12, GEN-13, ACC-18, ITN-18 (FX service), seed, test setup, release, AI_PROMPTS | `milestone-1` tag on GitHub points at PR #47, not the final `e4fde73`. Unpushed `fix/test-app-stop-cron-jobs`. Committed `.pyc`. Stale remote branches. Decide the `_id`/`id` contract (F6). README and `.env.example` for the frontend. Optional `PATCH /notifications/read-all` (F8). |

### Member 2: Accounts and admin

| Done | Missing or broken |
|---|---|
| ACC-01, 04, 05, 06, 07a, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 19; GEN-07 endpoint | **F1: cookie `Path=/api` blocks SSR** (ACC-19 contract change). Admin provider list needs (F2, with Members 3 and 5). |

### Member 3: Flights catalog and search

| Done | Missing or broken |
|---|---|
| FLT-01, 02, 03, 04, 05, 06, 08, 09, 11, 12 (a, c), 15, 17, 30; GEN-06; ITN-26 | **F2:** `GET /api/airlines` (admin list). **F3:** airline moderator "my flights" list. Optional: audit `AIRLINE_CREATED` for parity with hotels. Use one git email. |

### Member 4: Flight booking

| Done | Missing or broken |
|---|---|
| FLT-12 (b), 19, 21, 22, 23, 25, 26, 29; GEN-06 (booking and e-ticket views); GEN-11 (flight side) | **GEN-01 Partial:** no notification when a traveller cancels with a 0% refund. **PAY-03 Partial (flight side):** refund status and payment id missing from `GET /flight-bookings/:id` (F4, with Member 6). |

### Member 5: Hotels catalog, search and reviews

| Done | Missing or broken |
|---|---|
| HTL-01, 02, 03, 04, 05, 06, 08, 09, 10, 11, 12, 15, 23 (reviews), 24; ITN-25 | **GEN-05 Partial:** `GET /hotels/:id/rooms/available` unpaginated (F7). **F2:** `GET /api/hotels` (admin list, no dates). |

### Member 6: Hotel booking and payments

| Done | Missing or broken |
|---|---|
| HTL-16, 17, 18, 20, 21, 22, 23 (Completed transition); PAY-01, 02, 04; GEN-11 (hotel side) | **PAY-03 Partial:** refund status not on booking details, and no payment id on bookings (F4). **F5:** response DTOs for the 4 hotel-booking routes. **HTL-18 test:** add an N-parallel-for-fewer-rooms concurrency test. Pass the session to `notify()` in `createFlightCancellationRefund`. |

### Member 7: Itineraries and budgets

| Done | Missing or broken |
|---|---|
| ITN-01, 03, 05, 07, 08, 09, 10, 12, 14, 16, 18, 20, 21; GEN-09/10 for itineraries (own handler from #46) | Nothing functional. Process: only 1 merged PR of their own; the leader landed ITN-25/26 id fixes and moderation. Optional: move the role check to `@Roles(Role.USER)` so non-travellers get 403 before validation. Delete the stale `feature/GEN-09-10-itinerary-moderation`. |

### Member 8: Blog, community and moderation

| Done | Missing or broken |
|---|---|
| BLG-01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 12; GEN-09, GEN-10, GEN-07 (moderation entries) | Nothing functional. AI log `Student:` should be a full name, and there are no entries after 15 Nov. |

### Everyone (Milestone 2, frontend)

GEN-03, GEN-04, GEN-14, GEN-15, GEN-16 and GEN-17 are UI-only. GEN-03 is confirmation dialogs, GEN-04 is empty states, GEN-16 is loading and error states.

---

## 8. What blocks starting the frontend

1. **F1, cookie path.** Until the cookies use `Path=/` (and the team picks the proxy or CORS setup), no server-rendered private page can know the user. Client components can still call the API with `credentials: 'include'`. This is the only hard blocker for auth-dependent pages.
2. **F2 and F3, missing lists.** The admin provider screens, the moderator-creation form and the airline moderator dashboard have no data source.
3. **F4, booking ↔ payment/refund link.** Booking detail and payment-retry pages can't be built correctly.
4. **No `frontend/` folder or frontend conventions yet.** Before members start, agree on: ports (3001), the API client (single-flight refresh, `_id` normalisation, error-envelope mapping), the Stripe publishable key, and image `remotePatterns`.

Not blocking: public pages (search, hotel and flight details, blog, public itineraries, author pages) and client-side booking flows can start now.

---

## 9. Recommended order of fixes

1. **Member 1, today:**
   - Fix the `milestone-1` tag on GitHub, or confirm which commit was graded.
   - Push or drop `fix/test-app-stop-cron-jobs`.
   - Delete merged and stale remote branches.
   - Remove the `.pyc`.
2. **Member 2, first (unblocks SSR):**
   - Set cookie `Path=/`.
   - Update `docs/contracts/auth.md` and the tests.
   - Agree the dev topology with Member 1: Next.js on 3001 with a rewrite of `/api` and `/uploads` to 3000.
3. **Members 3 and 5, next (unblocks the admin and moderator dashboards):**
   - `GET /api/airlines`, `GET /api/hotels` (paginated, admin sees inactive).
   - `GET /api/airlines/:id/flights` (assigned moderator).
4. **Members 6 and 4 (requirement gaps):**
   - Add payment and refund status to both booking detail responses (closes PAY-03, F4).
   - Member 4 adds the `BOOKING_CANCELLED` notification on FLT-26 (closes GEN-01).
   - Member 6 adds hotel-booking response DTOs (F5).
5. **Member 5:** paginate `GET /hotels/:id/rooms/available` (closes GEN-05).
6. **Member 1:**
   - Publish the frontend API-client conventions: `_id` normalisation, error mapping, single-flight refresh.
   - Write the README and `.env.example` frontend section.
   - Scaffold `frontend/`.
7. **Hardening, alongside frontend work:**
   - Member 6: N-parallel hotel concurrency test, and pass the transaction session to `notify()`.
   - Member 3: `AIRLINE_CREATED` audit entry.
   - Member 7: `@Roles` on itinerary routes.
   - Member 1: optional `PATCH /notifications/read-all`.

Each fix is a small PR to develop with its requirement IDs. After each merge, re-run the full suite (605 tests today) and update traceability: PAY-03, GEN-01 and GEN-05 move back to Done when fixed.
