# Foundation (Member 1: Team Leader)

This document explains the foundation that Member 1 builds for the other seven members. It grows with each phase:

| Phase | Covers | Status |
|---|---|---|
| 0 | Requirements analysis | Written |
| 1 | Data model and contracts | Written |
| 2 | NestJS skeleton, seed and tests | Written |
| 3 | Shared services | To come |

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
- **Excel IDs in Swagger and commits**, even where the PDF uses an old or different ID (ACC-03, BLG-11, and ITN-09 on the itinerary hotel search). This is so graders can trace every endpoint to an Excel row (A-04).
- **Original reference IDs are kept as natural keys** (`CAI`, `cairo`, `EG`, `att-1`), because graders use these exact records. The one addition is an IANA time zone per airport and city (confirmed), which FLT-02 needs but the dataset lacks (A-01, A-02).
- **"Proposed" is visible everywhere.** Nothing invented is presented as a requirement. Every interpretation is listed with its status, and the Team Leader's decisions are logged at the top of assumptions.md (USD platform currency, time zones, owners, exchange-rate fallback).

### Questions a TA is likely to ask
1. **How do you know you covered every requirement?**
   The parser counts the rows in each sheet (104 + 11). A check script confirms that every Excel ID appears exactly once in `traceability.md`, with the correct mandatory or optional flag.
2. **What do you do when the PDF and the Excel disagree?**
   The Excel wins. Every disagreement is written down in `assumptions.md`. For example, GEN-11's booking states replace the work plan's "held" state, and ITN-18's "use the last cached rates when the API is down" replaces "return an error" (A-28).
3. **The airport dataset has no time zones, so how do you show local flight times (GEN-06)?**
   The seed adds a `timezone` field (for example `Africa/Cairo` for CAI) and keeps every original column and ID unchanged. Times are stored in UTC and converted with the airport's IANA zone.
4. **Some dependencies point to IDs like NEW-05 that don't exist. What did you do?**
   The parser reports them. We inferred their meaning from the rows that reference them (for example NEW-05 is reference data seeding, GEN-12) and recorded that in A-03.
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
  - it only inserts what is missing (`$setOnInsert` on each natural key), so seat counters, bookings and passwords are never reset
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
   No. Every country, city, airport and attraction keeps its original ID as its `_id`. The only additions are IANA time zones (which FLT-02 requires but the dataset lacks) and the currency list.
5. **How do your tests avoid the shared Atlas database?**
   They start an in-memory MongoDB replica set per test file and ignore `backend/.env`. Transactions work there too, which the booking tests need.
6. **How is pagination done?**
   Every list takes `page`, `limit` (default 10, max 50) and `sort`, and returns `{ items, page, limit, total, totalPages }`. Sorting is limited to fields each endpoint allows.
7. **Why is the Stripe raw body needed?**
   The webhook signature is computed over the exact bytes Stripe sent. If you parse and re-serialize the JSON, the signature check fails, so the raw bytes are kept in `req.rawBody`.
