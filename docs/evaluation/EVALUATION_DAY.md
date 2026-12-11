# Final evaluation day (Milestone 2)

Everything here follows the course's pack, [SP1_Final_Evaluation_Student_Pack.xlsx](SP1_Final_Evaluation_Student_Pack.xlsx) (sheets "Preparation Guide" and "Seed List"). Only the Team Leader runs the evaluation scripts. They work only on the separate evaluation database (its name ends in `_eval`) and never touch the development database.

## 1. One-time setup

### `backend/.env`
Add these lines and keep `MONGODB_DB_NAME` pointing at the development database. The names are also in `.env.example`.

| Variable | What to put |
|---|---|
| `EVAL_MONGODB_DB_NAME` | The evaluation database on the same cluster, for example `travel_booking_eval`. It must end in `_eval` and differ from `MONGODB_DB_NAME`. |
| `EVAL_PASSWORD` | The password of every evaluation account: 8 or more characters, at least one letter and one digit (ACC-01). It is written to `eval-kit/` for the evaluator. |
| `EVAL_UPLOAD_DIR` | Optional. The evaluation backend's image folder, relative to `backend/`. Default `uploads-eval` (git-ignored). |

These must already be set:
- `STRIPE_SECRET_KEY`: your `sk_test_...` key. The scripts refuse any other key.
- `STRIPE_WEBHOOK_SECRET`: the `whsec_...` that your own `stripe listen` prints.
- `FXRATES_API_KEY` and `FXRATES_API_BASE_URL` (`https://api.fxratesapi.com`).
- `MONGODB_URI`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.

### Reference data: Luxor
The Seed List needs a second Egyptian city and airport (Luxor / LXR) for F1, F2, H4 and I1, and for the Luxor parts of I2 and I4. The official `Mock Data.xlsx` doesn't have them yet.
- The seed checks first. If `luxor` or `LXR` is missing, it stops before writing anything and lists what is missing. They are never invented.
- When the course sends the updated datasets, put them in `docs/requirements/`, run `python -I docs/requirements/scripts/parse_excel.py` and commit the result.
- If the course names another official city, change `SECOND_CITY` in `backend/src/eval/seed-list.ts`. It is the only place that names it.

### If Luxor doesn't arrive in time: `--second-city=frankfurt` (A-72)
Add `--second-city=frankfurt` to `seed:eval`, `reset:eval` and `check:eval`. It uses the official city Frankfurt (airport FRA, Germany, Europe/Berlin) wherever the pack says Luxor. Nothing is invented, and every amount stays the same.

Why Frankfurt:
- FRA carries none of the Seed List's future flights;
- it is one hour from Cairo in December, so dates and local times stay simple;
- it has an official attraction (Römerberg).

The alternatives don't work:
- Riyadh, London and Paris are on F3, F4 and F5's routes (refused);
- Dubai carries F8 to F11 and the ITN-S02 searches;
- New York and Tokyo are 7 hours or more away.

The substitution is printed at the top of `eval-kit/README.md`, in the seed's output, and as the first row of the check (`SECOND-CITY`). **What the evaluator sees differently:**

| Seed ID | With Frankfurt |
|---|---|
| F1 | NW101 CAI -> **FRA**, D+5, 08:00 Cairo, arrives 11:30 Frankfurt local (4 h 30). Same cabins and prices (Economy 1,000, Business 2,000). |
| F2 | NW102 **FRA** -> CAI, D+9, 18:00 Frankfurt, arrives 23:30 Cairo. Same cabins and prices. |
| FLT-S03 to S05 searches | CAI -> FRA on D+5 and FRA -> CAI on D+9 (instead of LXR). |
| F6 | The departed history flight is CAI -> **DXB** (instead of CAI -> FRA), so F1/F2 are the only flights on the Frankfurt route. |
| H4 | "Frankfurt Riverside Hotel", Frankfurt, Germany (time zone Europe/Berlin). Rooms free D+7 to D+9, as in the pack. |
| I1 | "Cairo and Frankfurt highlights": countries **Egypt + Germany**, days Cairo, Cairo, Frankfurt, Frankfurt. Day 3 is "Visit Römerberg", day 4 "Frankfurt walking tour". ITN-S02: flights to Cairo are unchanged (F10/F11); the hotel search for the Frankfurt days finds H4. |
| I2 | "Nile journey: Cairo to Frankfurt": Egypt + Germany, days 4-5 in Frankfurt, transport "Flight" Cairo -> Frankfurt 600 EGP. It still contains "Nile". |
| I4 | Day 2 in Frankfurt, Egypt + Germany, transport "Flight" Cairo -> Frankfurt **1,000 EGP**. The total is still **4,500 EGP**. |

Everything else is exactly as in the pack:
- F3, F4, F5, F7, F8 to F11, EMPTY (CAI -> HND);
- FB3 (refund 500) and HB4 (refund 450);
- P4-P14, which still mention Luxor in their text (they are blog text, not reference data).

## 2. Commands, in order (PowerShell, from `backend/` unless noted)

Replace `2026-12-14` with the evaluation date D and `travel_booking_eval` with your `EVAL_MONGODB_DB_NAME`.

| When | Command | What it does |
|---|---|---|
| Days before (or the morning of) D | `npm run seed:eval -- --date=2026-12-14 --confirm=travel_booking_eval` (add `--second-city=frankfurt` until the official Luxor rows exist; then add it to check and reset too) | Loads the official reference data and every Seed List row through the real services, with real Stripe test payments and refunds. It also creates HOLD-F5 and the U4 lock, writes `eval-kit/` (git-ignored) and prints the check table. It refuses a database that already has data: use reset instead. |
| Any time | `npm run check:eval -- --confirm=travel_booking_eval` | Prints `Seed ID \| OK/MISSING/MANUAL \| details` for every row (the pack's "Ready?" column). Add `--stripe` to read every PaymentIntent back from Stripe. |
| The evaluation itself | `npm run start:eval` | Starts the backend on the evaluation database, without editing `.env`. |
| | `stripe listen --events "payment_intent.succeeded,payment_intent.payment_failed,refund.updated" --forward-to localhost:3000/api/payments/webhook` (any folder) | Forwards Stripe's signed webhooks. Keep it running during the whole slot. |
| | in `frontend/`: `npm run build` then `npm start` | The production frontend on port 3001, so the rendering strategies are the real ones. |
| About 10 minutes before the slot | `npm run reapply:eval -- --confirm=travel_booking_eval --item=U4,S1,FX1` | U4: a lock that expires 15 minutes from now. S1: backdates U2's session (see below). FX1: today's rates. |
| Right before FLT-S08 | `npm run reapply:eval -- --confirm=travel_booking_eval --item=HOLD-F5` | A fresh 10-minute Pending Payment hold on F5, owned by T12. Any earlier hold of T12 on F5 is expired first. |
| Before the BUILD question | in `frontend/`: `npm run build:record` | Saves the full `next build` output of this version to `docs/evaluation/next-build-output.txt`. |
| After the evaluation | `npm run reset:eval -- --date=2026-12-14 --confirm=travel_booking_eval` | Empties the evaluation database except the reference data and the FX cache, deletes its uploaded images, seeds again with the same D and rewrites `eval-kit/`. "Yes - restore" rows come back, and "Yes - remove" rows (NEW-MOD, AL3/H3, live registrations, new bookings) disappear. |

`--item=all` runs HOLD-F5, U4, S1 and FX1 together. Every script prints only the host and the database name, never a key or a password.

### S1: the inactive session (ACC-S06)
Our guard checks inactivity on every request: a session is valid only while `expiresAt` (last authenticated request + 30 minutes) is in the future. That check runs even when the 15-minute access cookie is still valid, and refresh uses the same rule.
1. In the browser kept for S1, log in as U2. Log in to that browser **last**: S1 targets U2's most recent session.
2. Right away, run `npm run reapply:eval -- --confirm=travel_booking_eval --item=S1`. It moves that session's last activity to 31 minutes ago and its expiry into the past.
3. Don't touch that window until ACC-S06. Its very next request is refused with 401 `SESSION_EXPIRED`, refresh fails too, and the page goes to login.

Notes:
- Focusing the tab makes the notification bell send a request. That request is the one refused, which is still the correct demo.
- MongoDB's TTL index removes the expired session document within about a minute. In the database viewer you may see no document, rather than an old one.
- `--all` backdates every U2 session, including other browsers logged in as U2.

### FXF: the FX failure demo (ITN-S05)
The backend calls FXRatesAPI only when today's rates aren't cached yet. So the demo needs a failing URL and cached rates that are not from today:
1. Show the normal case first. As U1, open I5's budget summary in EGP: today's rate date, no warning.
2. Stop the backend (Ctrl+C).
3. Run `npm run reapply:eval -- --confirm=travel_booking_eval --item=FX-STALE`. The cached rates are now marked as fetched yesterday.
4. Run `$env:FXRATES_API_BASE_URL='http://127.0.0.1:9'; npm run start:eval`. A value set in the terminal wins over `backend/.env`, and the key is never shown. The startup line confirms the override.
5. Reload I5's budget summary. The fetch fails, so the last cached rates are used, flagged as stale, with their rate date (ITN-18, A-28).
6. Afterwards: Ctrl+C, `Remove-Item Env:FXRATES_API_BASE_URL`, `npm run start:eval`. The next budget request fetches fresh rates (or run `--item=FX1`).

## 3. Setup checklist (Preparation Guide)

- [ ] Backend on the evaluation database: `npm run start:eval`, connected to Atlas (port 3000).
- [ ] Frontend production build running (port 3001).
- [ ] `stripe listen` running, and its `whsec_...` in `STRIPE_WEBHOOK_SECRET`.
- [ ] One browser session per role, each in its own browser profile or window:
  - U1, the main traveller;
  - A1, the admin;
  - M1, the airline moderator;
  - M3, the hotel moderator;
  - U2, idle, for S1;
  - a guest (private) window.

  The accounts are in `eval-kit/README.md`, along with who logs in for each scenario group.
- [ ] Swagger UI: `http://localhost:3000/api/docs`. Log in through `POST /api/auth/login` there for cookie auth.
- [ ] Stripe dashboard in **test mode**: Payments (every Confirmed booking's PaymentIntent is listed in the kit) and the refunds of FB2 and HB6.
- [ ] Database viewer (MongoDB Compass) on the cluster, database `EVAL_MONGODB_DB_NAME`. Read only.
- [ ] The code open in the editor.
- [ ] `npm run check:eval` shows no MISSING row (S1 and HOLD-F5 just after their re-apply).
- [ ] Re-apply U4, S1 and FX1 about 10 minutes before the slot. Re-apply HOLD-F5 right before FLT-S08.
- [ ] `eval-kit/files/` ready for the upload tests (row IMG).
- [ ] Tell the evaluator at the start: **no bonus is claimed** (see section 5).

## 4. Which Seed IDs each scenario uses

| Scenario | Seed IDs |
|---|---|
| ACC-S01 (registration, logins per role) | A1, M1, M3, NEW-MOD (unused registration email), F1 |
| ACC-S03 (suspended, locked) | U3, U4 (re-apply) |
| ACC-S05 (ownership) | FB1, F4, I1 |
| ACC-S06 (inactive session) | S1 (re-apply) |
| ACC-S07 (self-deactivation) | U5 (P15, I6, C2, an RV1 review), U1 (FB1, HB2 block it) |
| ADM-S01 (moderator and providers created live) | NEW-MOD, AL3 / H3 |
| ADM-S02 (accounts list, password reset) | U7, ACC-LIST |
| ADM-S03 (suspension, deactivation) | U6, M5, AL4, F9, FB4 |
| ADM-S04 (moderation, audit) | REP1-REP4, MOD1 (P6, C3), LOG1, I7 |
| FLT-S01 (moderator ownership, logo) | AL1, AL2, M2, F8, IMG |
| FLT-S02 (time zones) | F7 (local and UTC times in the kit) |
| FLT-S03 / S04 (search, round trip, booking) | F1, F2, F6 |
| FLT-S05 (filters, empty search) | F1, EMPTY |
| FLT-S06 (last seat, expiry) | F3, FB7 |
| FLT-S07 (my bookings, cancellation) | F4, FB2, FB3 (fallback: refund 500), FB6, F6 |
| FLT-S08 (airline cancels a flight) | F5, FB5, HOLD-F5 (re-apply), F4, FB1, F6 |
| FLT-S09 (moderator's bookings, CSV) | F4 |
| HTL-S01 (hotel profile, photos, block) | H2, M4, R5, IMG |
| HTL-S02 (room edits, delete rules) | R4, R6 (deletable), R7 (deletion refused), HB2, HB5 |
| HTL-S03 / S04 (search, filters, booking) | H1, H2, R1, R2, R5, R8, RV1 |
| HTL-S05 (unrated hotel) | H2 |
| HTL-S06 (multi-room hold, conflicts, expiry) | R3, R4, HB3, HB5 |
| HTL-S07 (my reservations, cancellation) | R8, HB1, HB4 (fallback: refund 450), HB6 |
| HTL-S08 (reviews) | HB1, HB2, RV1 |
| PAY-* (payments) | CFG, STR; PAY-S02: FB7, HB3 |
| ITN-S02 (flights and hotels for a city group) | I1, AL2, F10 / F11, H1, H4 |
| ITN-S03, S04 (editing, images) | I1, I4, IMG |
| ITN-S05 (budget conversion, FX failure) | I4, I5, FX1, FXF, CFG |
| ITN-S06, S07 (public search, clone, 60 days) | I2, I3 / I3c, I4 |
| BLG-S01 to S05 | P1, P2, P3, P4-P14, C1 / L1, I2, IMG |
| GEN-S01 (notifications, suspension) | NOT1, U6, M5 |
| GEN-S02, S03, S04, S05 | EMPTY; ACC-LIST, RV1, P4-P14; F7, IMG, LOG1; FB7 |
| REN-S01 to S05 | REN1-REN3 (docs/frontend/rendering.md), I2, P2, BUILD |

## 5. Bonus
None is claimed. Every bonus row in `docs/requirements/traceability.md` is "Deferred (bonus)":
- ACC-02, ACC-07, GEN-01-B (BON-MAIL), FLT-27 (BON-CHG), FLT-28, HTL-26, ITN-27, ITN-28, BLG-13, BON-01 (BON-AN), BON-02.

The code has no email sending, flight change, seat selection, analytics, favourites, review replies or PDF itinerary. The repository has no deployment configuration, so the deployment bonus isn't claimed either.

## 6. Safety rules
- The scripts refuse to run unless `EVAL_MONGODB_DB_NAME` ends in `_eval`, `--confirm` matches it, it differs from `MONGODB_DB_NAME` and Stripe is in test mode. They also check that the live connection is that database before writing.
- The seed refuses a database that already has data. Only reset empties it, and reset only touches the evaluation database.
- `eval-kit/` holds passwords. It is git-ignored: never commit it or share it outside the evaluation.
- Tests never use these scripts against Atlas: `test/e2e/eval-seed.e2e-spec.ts` runs them on the in-memory replica set with Stripe faked.
