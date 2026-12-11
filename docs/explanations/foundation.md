# Foundation (Member 1: Team Leader)

This document explains the foundation that Member 1 builds for the other seven members. It grows with each phase:

| Phase | Covers | Status |
|---|---|---|
| 0 | Requirements analysis | Written |
| 1 | Data model and contracts | Written |
| 2 | NestJS skeleton, seed and tests | Written |
| 3 | Shared services | Written |
| 4 | Official data update (2026-11-03) | Written |

## Phase 0: Requirements analysis

### How it works, in plain English
The official Excel is the authority for every rule, so the first job was to turn it into something every member can read, search and track.

1. **`docs/requirements/scripts/parse_excel.py`** opens the two Excel workbooks directly. An `.xlsx` file is a zip of XML files, so the script reads it with Python's standard library and nobody has to install anything. It writes:
   - **`requirements.md`**: every row of both sheets (Mandatory: 104, Bonus: 11), verbatim and grouped by module. At the end it reports duplicate IDs and dependency IDs that don't exist.
   - **`reference-data.md`** (top part): the four reference datasets (countries, cities, airports, attractions) with their columns, ID fields, foreign keys, row counts, full contents and integrity checks. Hand-written seeding notes sit below a marker line and survive reruns.
2. **`traceability.md`** has one row per Excel ID: mandatory or optional, endpoints, owner, a short acceptance-criteria summary and status. Owners come from the work plan. IDs the work plan doesn't cover were given the closest owner, marked **(confirmed)** after the Team Leader approved them on 2026-10-30.
3. **`assumptions.md`** lists every ambiguity or contradiction (A-01…) with a proposed interpretation and a status. It ends with the exact corrections the work plan PDF needs (W-01…).

When a member starts work, they read their rows in `traceability.md`, the full text in `requirements.md`, and the assumptions that name their member number.

### Key decisions and why
- **The Excel wins over the PDF and the work plan** (CLAUDE.md). For example, the booking states follow GEN-11 (Pending Payment, Confirmed, Completed, Expired, Cancelled), not the work plan's "held" state (A-05).
- **A script, not hand copying.** If the course staff update the Excel, rerunning the script regenerates `requirements.md` with no copy errors. It uses the standard library only because openpyxl and pandas weren't installed and members shouldn't need Python packages.
- **Deterministic output.** Rerunning on an unchanged Excel produces a byte-identical file, so any diff in a PR means the Excel really changed.
- **Excel IDs in Swagger and commits**, even where the PDF uses an old or different ID (ACC-03, BLG-11, and ITN-09 on the itinerary hotel search; the 2026-11-03 PDF fixed all but `GET /api/users/me`). This is so graders can trace every endpoint to an Excel row (A-04).
- **Original reference IDs are kept as natural keys** (`CAI`, `cairo`, `EG`, `att-1`), because graders use these exact records. Airport time zones come from the official `time_zone` column (added on 2026-11-03), and each city takes its airport's zone (A-01, A-02).
- **"Proposed" is visible everywhere.** Nothing invented is presented as a requirement. Every interpretation is listed with its status, and the Team Leader's decisions are logged at the top of assumptions.md (platform currency, now EGP under A-67; time zones, owners, exchange-rate fallback).

### Questions a TA is likely to ask
1. **How do you know you covered every requirement?**
   The parser counts the rows in each sheet (104 + 11). A check script confirms that every Excel ID appears exactly once in `traceability.md`, with the correct mandatory or optional flag.
2. **What do you do when the PDF and the Excel disagree?**
   The Excel wins. Every disagreement is written down in `assumptions.md`. For example, GEN-11's booking states replace the work plan's "held" state, and ITN-18's "use the last cached rates when the API is down" replaces "return an error" (A-28).
3. **How do you show local flight times (GEN-06)?**
   Each airport has its IANA zone (for example `Africa/Cairo` for CAI). The first dataset didn't include zones, so we used a confirmed mapping. Since 2026-11-03 the official `time_zone` column provides them, and the values match. Times are stored in UTC and converted with the airport's zone.
4. **Some dependencies pointed to IDs like NEW-05 that didn't exist. What did you do?**
   The parser reported them. We inferred their meaning from the rows that referenced them and recorded that in A-03. The instructors replaced them on 2026-11-03: four guesses were right, and NEW-02 turned out to be FLT-30, not GEN-01.
5. **Which requirements aren't in Milestone 1?**
   The UI-only rows: GEN-03, GEN-04 and GEN-14 to GEN-17, plus the redirect part of ACC-10. They are marked "Milestone 2 (frontend)", but their backend parts are still built, such as field-level validation errors and empty list envelopes (A-10). Bonus rows are "Deferred (bonus)".
6. **How are requirements assigned to team members?**
   They follow the work plan. IDs the work plan missed (for example FLT-30, HTL-17, ITN-25) go to the member whose endpoints they affect. The Team Leader confirmed these assignments, and they are marked "(confirmed)".
7. **Why are there endpoints in traceability.md that aren't in the PDF?**
   Some Excel rules need them, for example deactivating a hotel or airline (ACC-15), hiding content (GEN-10) and uploading an airline logo (GEN-08). PDF §8 allows extra endpoints "when justified". They were proposed in Phase 0, and the Team Leader confirmed them on 2026-10-30.

## Phase 1: Data model

### How it works, in plain English
- **One design for everyone.** `docs/data-model.md` describes every collection (26 of them), and each one has a Mongoose schema file in the folder of the member who owns it. For example `backend/src/flights/schemas/flight.schema.ts` is Member 3's, and `backend/src/hotels/schemas/room-night.schema.ts` is Member 5's.
- **Shared code** sits in `backend/src/common/`:
  - the enums (roles, the GEN-11 booking states with their allowed transitions, cabin classes and so on)
  - the Excel limits as constants (10-minute hold, page size 10, 5 images of up to 5 MB, 60 days and so on)
  - a money rounding helper
  - small embedded subschemas: images, refund tiers, policy acceptance, cancellation
- **Contracts.** Where two members' code meets, a contract in `docs/contracts/` says exactly who writes what and how:
  - cabin seats (Members 3 and 4)
  - room nights (Members 5 and 6)
  - booking states and the payment interface (Members 6 and 4)
  - provider deactivation (Members 2, 3 and 5)
  - hiding and deleting reported content (Members 8, 5 and 7)
- **A minimal backend project** (NestJS 12, Mongoose 9, TypeScript 6, Jest) already exists, so the schemas can be type-checked and tested now. `npm run test:schemas` starts an in-memory MongoDB replica set, builds every index and proves the key guarantees. Phase 2 adds the app itself on top.

### Key decisions and why
- **Embed or reference.** Data is embedded when it's bounded, owned by one parent and changed together with it: cabins in a flight, itinerary days, booking snapshots, images. It's referenced when it grows without limit or has its own lifecycle: rooms, comments, likes, reviews, payments, notifications.
- **Seats are embedded in the flight, so a hold is one atomic update.** `findOneAndUpdate` matches "this cabin has at least n seats available" and decrements in the same operation. The test fires 20 parallel holds at a 5-seat cabin and exactly 5 succeed.
- **Hotel nights are documents with a unique index.** Each occupied room-night is a `room_nights` document, unique per (room, date). A multi-room reservation inserts all its nights in one transaction, so if any night is taken the whole reservation rolls back. The test runs two parallel two-room reservations and exactly one wins.
- **Bookings copy what they agreed to.** Fare, room price and the provider's policies are copied at hold time, so later edits by an airline or hotel never change an existing booking, and refunds use the policy that applied (A-35).
- **One set of booking states** (GEN-11) for flights and hotels, with the legal transitions in code (`canTransition`). Every transition is a conditional update on the current state, so the webhook and the expiry job can't both win.
- **Itinerary day numbers and dates are computed, not stored** (A-44). Deleting or moving a day can't leave the numbering wrong.
- **Reference data keeps the official IDs as `_id`** (A-43), so graders' IDs (`CAI`, `cairo`, `EG`, `att-1`) work in every endpoint.
- **NestJS 12** packages are ES modules. The project follows the official Nest 12 starter (CommonJS app, `module: nodenext`, Jest run with `--experimental-vm-modules`), and every version satisfies `@nestjs/mongoose`'s peer dependencies.

### Questions a TA is likely to ask
1. **How do you stop two users from booking the last seat?**
   The seat counters live inside the flight document. A hold is a single `findOneAndUpdate` whose filter requires `seatsAvailable >= n` and whose update does `$inc`. MongoDB applies it atomically per document, so only as many holds as there are seats can match. A round trip holds both legs in one transaction.
2. **How do you stop overlapping hotel bookings, including multi-room ones?**
   Every occupied room-night is a document with a unique (roomId, date) index. A reservation inserts all its nights inside a transaction, and one duplicate makes the entire reservation roll back. Blocks use the same documents, so a block can't land on a booked night either.
3. **What happens when a hold expires?**
   A scheduled job, plus a check on every request that uses the hold, changes the booking from PENDING_PAYMENT to EXPIRED with a conditional update and then releases the seats or nights. We don't rely on a TTL index, because deleting a document wouldn't give the seats back.
4. **Why are cabins embedded but rooms referenced?**
   Cabins are at most four per flight and must change atomically with the flight's seat counters. Rooms are individually bookable units that are edited, deactivated and reserved on their own, and their occupancy is tracked per night in a separate collection.
5. **If an airline changes its price or refund policy, what happens to existing bookings?**
   Nothing. The booking stores the fare and a copy of the policies from when it was made, and refunds are computed from that copy.
6. **How do you reorder itinerary days without breaking dates?**
   Days are an ordered array, and a day's number and date are computed from its position. Moving a day is one array change in one atomic document update, and the numbers and dates follow automatically.
7. **Why one collection for all users?**
   Login, status checks (suspended or deactivated on every request) and the admin account list work the same for every role. A moderator's single airline or hotel is a small embedded assignment, validated against the role.
8. **How do you know the schemas and indexes really work?**
   `npm run test:schemas` builds every index on an in-memory replica set and checks each unique index, the schema rules, and both concurrency guarantees.

## Phase 2: Skeleton, seed and tests

### How it works, in plain English
- **Start-up.** `main.ts` creates the Nest app. `configureApp()` (in `app.setup.ts`) then adds everything that makes it ours:
  - the `/api` prefix
  - security headers (helmet), the cookie parser, and CORS that lets the frontend send cookies
  - input validation on every request
  - one error format for every failure
  - Swagger at `/api/docs`

  The tests call the same `configureApp()`, so they check exactly what runs in production.
- **Configuration.** `config/env.validation.ts` checks `backend/.env` at start-up and stops with a clear message if something is missing. It names the variable, never its value. Tests don't read `.env` at all, so they can never reach the shared Atlas database.
- **Modules.** There's one module per work-plan area, and each folder has a README naming its owner. Each module already registers its own schemas, so owners only add controllers and services.
- **Shared conventions** (`common/`, explained in `docs/contracts/api-conventions.md`):
  - the error shape
  - `ListQueryDto` and `paginate()` for every list (page size 10)
  - Swagger decorators
  - `@Public()`
  - time-zone, money and password helpers
- **Reference-data endpoints** (`GET /api/countries`, `/cities`, `/currencies`, `/attractions`) show the official data and serve as the example module.
- **The seed** loads the official datasets with their original IDs, plus demo accounts, airlines, hotels, rooms and 60 days of flights. It refuses to run without `--confirm=<database name>`, and it never deletes anything.
- **Tests.** `createTestApp()` starts the real app on an in-memory MongoDB replica set. The example e2e test shows every member how to test their endpoints.

### Key decisions and why
- **One error shape** `{ statusCode, error, code, message, details, path, timestamp }`, produced by a single global filter. Every module and every failure looks the same in Swagger and in the frontend, and `details` gives field-level messages (GEN-02).
- **`forbidNonWhitelisted`:** unknown fields are rejected, not silently dropped. This blocks tricks like sending `role: ADMIN` at registration (ACC-18).
- **`rawBody: true`:** Stripe signs the exact bytes it sends, so Member 6's webhook needs the raw body next to the parsed JSON.
- **The seed is safe on a shared database:**
  - it never deletes
  - it only inserts demo documents that are missing (`$setOnInsert` on each natural key), so seat counters, bookings and passwords are never reset. Since Phase 4, the read-only reference data is refreshed with `$set` instead.
  - it must be told the exact database name
  - reruns just extend the flight and room windows
- **Indexes are created with `createIndexes()`, never `syncIndexes()`:** the latter can drop indexes on the shared database.
- **The official data is exported once from the Excel to JSON** by the same parser as Phase 0, so the seed has no spreadsheet dependency and the IDs are copied exactly.
- **NestJS 12 setup follows the official starter:** ES-module packages, and Jest run with `--experimental-vm-modules`.

### Questions a TA is likely to ask
1. **What happens if I send an invalid or extra field?**
   You get a 400 in the standard error shape with `code: VALIDATION_FAILED` and a `details` entry per field. Unknown fields are rejected (`forbidNonWhitelisted`).
2. **Where are JWTs stored? Why can't the frontend read them?**
   In httpOnly, SameSite cookies (Secure in production) named `access_token` and `refresh_token`. JavaScript can't read httpOnly cookies, and tokens are never put in a response body (ACC-19). Swagger sends the cookie automatically after login.
3. **How do you stop the seed from wiping the shared database?**
   It only runs with `--confirm=<the target database name>` and a valid `SEED_PASSWORD`. It never deletes, and it only inserts documents that don't exist yet. Only the Team Leader runs it.
4. **Are the official datasets changed?**
   No. Every country, city, airport and attraction keeps its original ID as its `_id`. The only additions are each city's time zone (taken from its airport) and the currency list. Airport time zones are the official `time_zone` values (Phase 4).
5. **How do your tests avoid the shared Atlas database?**
   They start an in-memory MongoDB replica set per test file and ignore `backend/.env`. Transactions work there too, which the booking tests need.
6. **How is pagination done?**
   Every list takes `page`, `limit` (default 10, max 50) and `sort`, and returns `{ items, page, limit, total, totalPages }`. Sorting is limited to fields each endpoint allows.
7. **Why is the Stripe raw body needed?**
   The webhook signature is computed over the exact bytes Stripe sent. If you parse and re-serialize the JSON, the signature check fails, so the raw bytes are kept in `req.rawBody`.

## Phase 3: Shared services

### How it works, in plain English
- **Audit log (GEN-07).** Admin and moderator actions call `AuditLogService.log()`, which appends who did what to which target, with a small `details` object. Keys that look like passwords or tokens are removed. `list()` gives Member 2's admin endpoint a filtered, paginated, newest-first view. Nothing ever edits or deletes an entry.
- **Notifications (GEN-01).** Modules call `NotificationsService.notify()` (or `notifyMany()` for many users, such as all passengers of a cancelled flight). Users read theirs at `GET /api/notifications`, newest first with an unread count, and mark them read at `PATCH /api/notifications/:id/read`. Only the recipient can mark a notification; anyone else gets a 404, as if it didn't exist.
- **Image uploads (GEN-08).** A module's image endpoint uses `ImageUploadInterceptor`, which takes one file of at most 5 MB. `UploadsService.saveImage()` then checks it really is a JPG or PNG by looking at its first bytes as well as its declared type, saves it under a random name, and returns the URL to store. Images are served at `/uploads/<file>`.
- **Exchange rates (ITN-18).** `ExchangeRatesService.convertMany()` converts budget amounts into the user's currency.
  - Rates come from FXRatesAPI at most once a day and are saved in the database.
  - If the API is down, the last saved rates are used and marked stale, with their date.
  - The service answers with an error only for an unsupported currency (400), a missing rate (422), or no rates at all (503).
- **The logged-in user.** Login is Member 2's job. Shared code reads the user from `request.user` in an agreed shape (`AuthUser`). Until Member 2's guard exists, the notification endpoints honestly return 401. Tests can stand in for a logged-in user with a test-only header.

### Key decisions and why
- **No auth built here.** The work plan gives guards to Member 2, so Phase 3 only fixes the contract (`AuthUser` on `request.user`). That keeps the Git history honest about who built what, and the endpoints work unchanged once login lands.
- **The API client is a separate injectable class** (`FxRatesClient`). Tests swap in a fake, so they're fast, repeatable and never spend the real API quota. The single real call is a command the Team Leader runs (`npm run fx:check`).
- **Fetch once a day and keep the history.** That respects the API limits and ITN-18 ("once per day … cached in the database"). Each day's rates are a separate record, so a fallback can always show the date of the rates it used.
- **Concurrent requests share one API call**, so ten users opening a budget at once cause a single fetch.
- **The file signature is checked, not just the extension or MIME type.** A renamed PDF or script can't be stored as an "image". Random file names mean a user's file name never becomes a path on the server.
- **Services accept an optional transaction session.** An audit entry or notification then commits or rolls back together with the booking or admin change that caused it.

### Questions a TA is likely to ask
1. **What happens if FXRatesAPI is down?**
   The service uses the most recent rates saved in MongoDB and marks the result `stale: true`, with the date of those rates. Only if nothing has ever been saved does it answer 503 `EXCHANGE_RATES_UNAVAILABLE`.
2. **What about an invalid currency, or a missing rate?**
   An unsupported or invalid code gives 400 `UNSUPPORTED_CURRENCY`. A pair the provider didn't return gives 422 `EXCHANGE_RATE_MISSING`. Both use the shared error shape.
3. **How often do you call the exchange-rate API?**
   At most once per UTC day. Every other conversion that day reads the cached rates from the database, and simultaneous requests share one call.
4. **How do you stop someone uploading a non-image or a huge file?**
   Multer stops anything over 5 MB with a 413. The service then checks both the declared type and the first bytes of the file (JPEG `FF D8 FF`, PNG `89 50 4E 47…`), so a renamed file is rejected with 400. A 6th image on a post gives 409.
5. **Can a user read or mark someone else's notifications?**
   No. Both the list and mark-as-read are filtered by the logged-in user's ID, and another user's notification answers 404, exactly like a missing one.
6. **How does the notifications endpoint know who is logged in?**
   Member 2's global guard verifies the httpOnly cookie and puts the user on the request; the controller reads it with Member 2's `@CurrentUser()` and allows every role with `@Roles(...)`. A guest gets 401, even with a forged test header (`notifications-auth.e2e-spec.ts` runs the real guard).
7. **Can an admin change the audit log?**
   No. There's no update or delete anywhere. Entries are only appended, and sensitive values are stripped before saving.
8. **Which actions are audit-logged, and why those?**
   The ones in A-33: account and provider status changes, moderator creation, admin password resets, report handling, hiding and deleting content, flight cancellation, and (since 2026-11-20) hotel creation plus a hotel moderator deactivating, reactivating or deleting a room, or blocking or unblocking its dates. They are the admin and moderator actions that change what other people can see or book. Each module calls the one shared `AuditLogService`; the list of allowed actions is the `AuditAction` enum, so a typo can't create a new kind of entry.

## Phase 4: Official data update (2026-11-03)

### How it works, in plain English
- On 2026-11-03 the instructors replaced the project PDF, the requirements Excel and the reference datasets. The new files are in `docs/requirements/`, and `parse_excel.py` regenerated `requirements.md`, `reference-data.md` and the seed's `reference-data.json` from them.
- **What changed** (A-57):
  - `Airports.csv` now has an official `time_zone` column.
  - Germany gained Frankfurt: city `frankfurt`, airport FRA (Europe/Berlin) and attraction `att-8` (Römerberg).
  - The Excel's NEW-xx dependency IDs are now real IDs.
  - The PDF fixed its requirement-ID labels and lists the provider deactivate/reactivate endpoints.
- **Seed.** Each airport's `timezone` is copied from the official column. Before writing anything, the seed checks that every airport has a valid IANA zone and every city has an airport to take its zone from. If not, it stops with a message naming the airport or city.
- **Reruns.** Reference data is written with `$set`, so every run makes the database match the official file and adds new official rows. Demo data (users, airlines, hotels, rooms, flights) still uses `$setOnInsert`. Nothing is ever deleted.
- **Demo flights.** Two new daily routes use FRA: SPX401 CAI→FRA at 09:00 Cairo time and SPX402 FRA→CAI at 15:30 Frankfurt time.

### Key decisions and why
- **The official column replaces our mapping, but the field name stays `timezone`.** Members 3 to 6 already read `airport.timezone` and `city.timezone`, so nothing outside the seed changes. The official values equal our confirmed mapping for the 7 old airports.
- **Fail loudly, before any write.** A missing zone would silently break local times (GEN-06), so the seed refuses to run rather than invent one. All checks run before the first database write, so a bad file leaves the shared database untouched.
- **`$set` for reference data, `$setOnInsert` for demo data.** Reference data is read-only and owned by the instructors, so the file always wins. Demo data is changed by members and by real bookings (seat counters, moderator edits, passwords), so it must never be overwritten.
- **New flight numbers for FRA instead of changing existing routes.** Because of `$setOnInsert`, rerouting an existing flight number would leave old days pointing to the old airport and new days to FRA. New numbers use the existing unique key (airline, flight number, local departure date), so reruns never duplicate them.
- **City zones are derived, not hard-coded.** A city takes its airport's zone, so the next dataset update needs no code change unless a city gets airports in two different zones, which the seed reports.

### Questions a TA is likely to ask
1. **Where do airport time zones come from?**
   From the official `Airports.csv` `time_zone` column, stored as `timezone`. Flight times are stored in UTC and shown in the departure and arrival airports' zones.
2. **What if an airport had no time zone in the file?**
   The seed stops before writing anything, with an error such as `Airport "FRA" has no time_zone in Mock Data.xlsx Airports.csv`. A test covers this.
3. **How does a hotel in Frankfurt know what "today" is?**
   Frankfurt's city zone is FRA's zone, Europe/Berlin (A-02), so "check-in can't be in the past" uses the date in Berlin.
4. **Rerunning the seed: will it overwrite bookings or seat counts?**
   No. Only reference data is refreshed. Flights, rooms, users, airlines and hotels are only inserted when missing. A test changes seat counters, reruns the seed and checks they are kept and that no collection grows.
5. **How did the database get Frankfurt without being reset?**
   The rerun upserts by original ID: existing rows are refreshed and the 3 new rows (frankfurt, FRA, att-8) are inserted. Nothing is deleted. A test simulates a database seeded before the update and checks exactly 3 rows are created.
6. **Did the requirement changes affect any code?**
   No. The Excel only replaced placeholder dependency IDs, which match our earlier interpretations except NEW-02 (FLT-30, already built into the flight status rules). The PDF ID fixes match what Swagger already used (A-04).
7. **How do you know exactly what changed between versions?**
   Both workbooks were compared cell by cell against the versions in git history, and both PDFs were converted to text and diffed. The full list is in assumptions.md A-57.

## Phase 5: Release readiness (2026-11-20)

### How it works, in plain English
- **Robustness test** (`test/e2e/robustness.e2e-spec.ts`). It reads the Swagger document, so it always covers every route, including ones added later. For each operation and each of the four roles it sends a malformed ID and a missing ID for every path parameter, malformed `page`, `limit`, `sort` and date queries, and empty or unknown bodies. It fails if any answer is a 500. About 4,400 requests run in roughly 10 seconds.
- **Notifications on Member 2's decorators.** The temporary `require-auth-user.ts` helper (A-53) is gone; the controller uses `@CurrentUser()` and `@Roles()` like every other module.
- **AI log combiner** (`scripts/combine_ai_logs.py`). Members keep writing only their own `docs/ai-logs/<name>.txt`. Right before the release, the Team Leader runs `python scripts/combine_ai_logs.py` to write `AI_PROMPTS.txt` in member order. `--check` only reports problems: an entry missing a section, a missing closing `====` line or newline, or a log file that isn't mapped to a member.

### Key decisions and why
- **Generate the robustness cases from Swagger instead of listing routes by hand.** A hand-written list goes stale as members add endpoints; the Swagger document can't, because it is built from the controllers.
- **One test app per test file.** `createTestApp()` loads `AppModule` once per file, so a second app in the same file would reuse the first one's (stopped) database settings. Tests that need the real guard and tests that use `fakeAuth` live in separate files.
- **Combine the AI logs with a script, at the very end.** Combining earlier would freeze logs that members are still appending to, and copying by hand risks dropping entries.

### Questions a TA is likely to ask
1. **How do you know no endpoint crashes on bad input?**
   `robustness.e2e-spec.ts` sends malformed input to every route as every role and asserts that none answers 500. Malformed IDs become 400 through the ValidationPipe or the global filter (which maps Mongoose cast errors), and missing ones become 404.
2. **Why is the notifications endpoint open to every role?**
   GEN-01 notifications go to users and to moderators (for example a provider deactivation), and admins may receive them too. Each person only ever sees their own notifications.
3. **Who writes AI_PROMPTS.txt?**
   Nobody by hand. Each member logs to their own file, and the leader runs the combiner once before submission, so the file is complete and each entry is verbatim.
