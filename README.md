# Travel Planning & Booking Platform

GIU Software Project I, Winter 2026, built by a team of 8.
**Milestone 1** (due 20 Nov 2026) is the NestJS backend and REST API on MongoDB Atlas, graded through Swagger UI.
**Milestone 2** (due 11 Dec 2026) is the Next.js frontend in `frontend/`, connected to that backend.

| | |
|---|---|
| Stack | NestJS 12, TypeScript 6, MongoDB Atlas + Mongoose 9, Swagger, Jest + supertest + mongodb-memory-server, Stripe (test mode), FXRatesAPI |
| Frontend stack | Next.js 16 (App Router) + TypeScript, Tailwind CSS 4, React Hook Form + Zod, Playwright |
| **Frontend** | **`http://localhost:3001`** (forwards `/api` and `/uploads` to the backend) |
| API | `http://localhost:3000/api` |
| **Swagger UI** | **`http://localhost:3000/api/docs`** (JSON: `/api/docs-json`) |
| Rules for contributors | [CLAUDE.md](CLAUDE.md) and the work plans [docs/team-work-plan.pdf](docs/team-work-plan.pdf) (Milestone 1), [docs/team-work-plan-m2.pdf](docs/team-work-plan-m2.pdf) (Milestone 2) |

## 1. Prerequisites
- **Node.js 26** (everyone uses the same version) and npm.
- **Git** and the **GitHub CLI**: `winget install --id GitHub.cli`, then `gh auth login`.
- Members 4 and 6 also need the **Stripe CLI** to test webhooks.

## 2. Setup
```bash
git clone <repo-url>
cd Travel-Booking-Platform
git checkout develop && git pull
cd backend
cp .env.example .env       # then fill in the values the Team Leader sends you privately
npm install
```

## 3. Environment variables (`backend/.env`)
`.env` is git-ignored. Never commit it or paste its values anywhere (Git, chat, AI tools). The names are listed in `backend/.env.example` and the root `.env.example`.

| Variable | Required | Who provides it |
|---|---|---|
| `MONGODB_URI` | **yes** | Team Leader, privately (the shared Atlas cluster) |
| `MONGODB_DB_NAME` | no (default `travel_booking`) | fixed |
| `NODE_ENV` | no (default `development`) | `production` makes cookies Secure |
| `PORT` | no (default `3000`) | |
| `CORS_ORIGINS` | no (default `http://localhost:3001`) | the Milestone 2 frontend origin(s), comma-separated |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | Distinct secrets of at least 32 bytes, supplied privately by the Team Leader |
| `STRIPE_SECRET_KEY` | for payments (Member 6) | Member 6's Stripe **test** account (`sk_test_...`), privately |
| `STRIPE_WEBHOOK_SECRET` | for payments (Members 4, 6) | printed by **your own** `stripe listen` (`whsec_...`) |
| `FXRATES_API_KEY`, `FXRATES_API_BASE_URL` | for exchange rates (Member 7's budget summary) | Team Leader, privately |
| `UPLOAD_DIR` | no (default `uploads`, i.e. `backend/uploads/`, git-ignored) | where uploaded images are stored; served at `/uploads/<file>` |
| `SEED_PASSWORD` | only for `npm run seed` | Team Leader only |
| `EVAL_MONGODB_DB_NAME` | only for the evaluation scripts (section 12) | Team Leader: the evaluation database, ending in `_eval`, different from `MONGODB_DB_NAME` |
| `EVAL_PASSWORD` | only for the evaluation scripts | Team Leader: the password of every evaluation account (ACC-01 rules) |
| `EVAL_UPLOAD_DIR` | no (default `uploads-eval`, git-ignored) | the evaluation backend's image folder |

The app checks these variables at startup and stops with a clear message naming any that are missing (it never prints their values).

## 4. Run
```bash
cd backend
npm run start:dev          # watch mode
# open http://localhost:3000/api/docs
```
- Production build: `npm run build`, then `npm run start:prod`.
- Format your code before committing: `npm run format`.

## 5. Tests (never touch Atlas)
```bash
cd backend
npm test                   # everything
npm run test:e2e           # API tests (test/e2e/*.e2e-spec.ts)
npm run test:schemas       # data-model indexes, rules and concurrency guards
npm run typecheck
```
- Tests run on an **in-memory MongoDB replica set** (transactions work) and ignore `backend/.env`.
- The first run downloads a MongoDB binary.
- Copy `backend/test/e2e/reference-data.e2e-spec.ts` for your module's tests. `createTestApp({ fakeAuth: true })` overrides authentication only for isolated module tests (`backend/test/e2e/notifications.e2e-spec.ts`); `notifications-auth.e2e-spec.ts` shows the same endpoints behind the real guard. Use one `createTestApp()` per test file.
- `backend/test/e2e/robustness.e2e-spec.ts` sends malformed IDs, queries and bodies to every route in Swagger as every role and fails if any answers 500. It covers new endpoints automatically.
- Tests never call FXRatesAPI. The Team Leader can check the real API once with `npm run fx:check` (it prints rates, never the key, and writes nothing).

## 6. Seeding: Team Leader only
The Atlas database is shared by all 8 members. **Only the Team Leader runs the seed.** Nobody drops or deletes collections or writes test data to Atlas.
```bash
cd backend
npm run seed -- --confirm=travel_booking
```
- The seed refuses to run without `--confirm=<database name>` (it must match `MONGODB_DB_NAME`) and a valid `SEED_PASSWORD`.
- It never deletes anything. It is safe to rerun:
  - the reference data is refreshed from the official file (`$set`), so new official rows are added and official values win
  - demo documents are only inserted when missing (`$setOnInsert`), so a rerun only adds missing flight days and extends room availability
- It loads:
  - the official reference datasets with their **original IDs**: 8 countries, 8 cities, 8 airports (each with its official IANA `time_zone`), 8 attractions, plus the 7 supported currencies. Each city takes its airport's time zone.
  - 2 admins
  - 3 fictional airlines and 4 fictional hotels, each with one moderator
  - 3 demo users
  - rooms bookable for the next 180 days
  - daily flights for the next 60 days on 21 routes, including Frankfurt (SPX401 CAI→FRA, SPX402 FRA→CAI)
- Demo accounts (all use `SEED_PASSWORD`):

  | Role | Emails |
  |---|---|
  | Admins | `admin1@travel.test`, `admin2@travel.test` |
  | Airline moderators | `mod.spx@travel.test` (Sphinx Air), `mod.fga@travel.test` (Falcon Gulf Airways), `mod.asw@travel.test` (Atlas Skyways) |
  | Hotel moderators | `mod.nile-garden@travel.test`, `mod.palm-creek@travel.test`, `mod.rue-lumiere@travel.test`, `mod.thames-corner@travel.test` |
  | Users | `user1@travel.test`, `user2@travel.test`, `user3@travel.test` |

## 7. Frontend (Milestone 2)
The Next.js app lives in `frontend/`. It runs on **port 3001**; the backend stays on **3000**.
Next.js forwards `/api/*` and `/uploads/*` to the backend, so the browser sees **one origin**: the backend's httpOnly login cookies (ACC-19) and uploaded images just work, without CORS. The browser never calls port 3000 directly.

### Setup
```bash
cd frontend
cp .env.example .env.local     # BACKEND_URL (default http://localhost:3000) and the Stripe publishable key
npm install
npx playwright install chromium   # once, for npm run e2e
```

| Variable (`frontend/.env.local`) | Required | What it is |
|---|---|---|
| `BACKEND_URL` | no (default `http://localhost:3000`) | Where Next.js forwards `/api` and `/uploads`. Server-side only. |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | for checkout (Members 4, 6) | Stripe **publishable** test key (`pk_test_...`) from Member 6, privately. The only public frontend setting. |

`.env.local` is git-ignored, like `backend/.env`. The backend's `CORS_ORIGINS` already defaults to `http://localhost:3001`.

### Run
Two terminals. For day-to-day page work, use the **in-memory backend**: it is seeded with the demo accounts and data, starts empty every time, and never reads `backend/.env` or touches Atlas.
```bash
# terminal 1: backend on 3000, in-memory MongoDB + seed (needs `npm ci` in backend/ once)
cd frontend && npm run backend:memory
# terminal 2: frontend on 3001
cd frontend && npm run dev          # open http://localhost:3001
```
- Every demo account (see section 6) uses the password `Travel2026!` on the in-memory backend.
- Payments need Stripe test keys, which the in-memory backend doesn't have. Members 4 and 6 test checkout against their own backend with `stripe listen --forward-to localhost:3000/api/payments/webhook` running.

### Checks before every PR
```bash
cd frontend
npm run lint
npm run typecheck
npm run build
npm test            # unit tests (tests/unit/), no browser, no server
npm run e2e         # Playwright browser tests (e2e/): builds and starts both apps on an in-memory, seeded database
```
`npm run e2e` starts its own backend on port 3100 (in-memory MongoDB, never Atlas) and its own Next.js production build on 3101, so it can run next to `npm run dev`. Details and troubleshooting: `docs/frontend/conventions.md` section 16.

Each member builds pages only in their own route folders and `components/<module>/`. See the frontend rules in [CLAUDE.md](CLAUDE.md). The page-building guide is `docs/frontend/conventions.md` and the per-route rendering table is `docs/frontend/rendering.md`.

## 8. Project map
| Folder (`backend/src/`) | Owner | Area |
|---|---|---|
| `common/`, `config/`, `database/`, `seed/`, `reference-data/`, `notifications/`, `audit/`, `exchange-rates/`, `uploads/` | Member 1 | Foundation, shared services, reference data |
| `accounts/` | Member 2 | Auth, sessions, profile, guards, admin accounts and providers |
| `flights/` | Member 3 | Airlines, airports, flights, cabins, policies, search |
| `flight-bookings/` | Member 4 | Seat holds, flight bookings, e-tickets |
| `hotels/` | Member 5 | Hotels, rooms, availability, search, reviews |
| `hotel-bookings/`, `payments/` | Member 6 | Hotel bookings, policies, Stripe payments, refunds |
| `itineraries/` | Member 7 | Itineraries, days, budgets, FX summary, public itineraries |
| `blog/`, `moderation/` | Member 8 | Posts, comments, likes, reports, admin moderation |

Each folder has a README naming its owner, requirement IDs and endpoints.

The frontend (`frontend/`) follows the same split: Member 1 owns the layout, providers, `components/ui/`, `lib/` and the config files. Each member owns their routes in `frontend/app/` and `frontend/components/<module>/` (Milestone 2 work plan).

## 9. Documentation
| Document | What it is |
|---|---|
| [docs/requirements/traceability.md](docs/requirements/traceability.md) | Every Excel requirement ID with its owner, endpoints and status |
| [docs/requirements/requirements.md](docs/requirements/requirements.md) | The full Excel text (generated) |
| [docs/requirements/assumptions.md](docs/requirements/assumptions.md) | Every interpretation (A-01…) |
| [docs/data-model.md](docs/data-model.md) | All entities, embed vs reference, indexes |
| [docs/api/evaluation-demo.md](docs/api/evaluation-demo.md) | **The Swagger walkthrough for the evaluation**: every module, in order, with example bodies |
| [docs/contracts/](docs/contracts/) | Agreements between modules, plus [api-conventions.md](docs/contracts/api-conventions.md) and [shared-services.md](docs/contracts/shared-services.md) (audit, notifications, uploads, exchange rates) |
| `docs/explanations/` | How each module works and what a TA may ask |
| `docs/ai-logs/` | Each member's AI prompt log (combined into `AI_PROMPTS.txt` before submission by `python scripts/combine_ai_logs.py`) |

## 10. Git workflow
- `main` is for releases only. `develop` is for integration.
- Branch from the latest `develop` as `feature/<REQ-ID>-<description>`.
- Use Conventional Commits with requirement IDs, e.g. `feat(flights): FLT-22 add seat hold with expiry`.
- Open a PR to `develop`; the Team Leader reviews and merges.
- Line endings are LF for everyone (`.gitattributes`).

## 11. Release (Team Leader)
1. Every mandatory row in [traceability.md](docs/requirements/traceability.md) is Done, including the UI-only IDs (GEN-03, GEN-04, GEN-14 to GEN-17).
2. `cd backend && npm ci && npm run typecheck && npm run build && npm test`: all green. Run it on its own, not next to a frontend build.
3. `cd frontend && npm run lint && npm run typecheck && npm test && npm run e2e`: all green. `npm run e2e` includes the production build and the release walkthrough (`e2e/release-walkthrough.spec.ts`).
4. `python scripts/combine_ai_logs.py --check` reports nothing, then `python scripts/combine_ai_logs.py` writes `AI_PROMPTS.txt`. Run it again after any member's last AI log change.
5. Reseed Atlas (section 6) and walk through [docs/api/evaluation-demo.md](docs/api/evaluation-demo.md) in Swagger and every role's workflow in the frontend.
6. Merge `develop` into `main` and tag the milestone: `milestone-1` (20 Nov 2026, `e4fde73`), then `milestone-2` (Milestone 2).

## 12. Evaluation (Team Leader only)
The final evaluation follows the course's pack in `docs/evaluation/`. The day's checklist, the S1 and FX failure demos, and the Seed IDs per scenario are in **[docs/evaluation/EVALUATION_DAY.md](docs/evaluation/EVALUATION_DAY.md)**.

The scripts work only on a separate evaluation database on the same cluster: `EVAL_MONGODB_DB_NAME`, ending in `_eval`. They refuse to run unless `--confirm` matches it, it differs from `MONGODB_DB_NAME` and the Stripe key is a test key. Run them from `backend/` (PowerShell), with D the evaluation date:

```powershell
npm run seed:eval    -- --date=2026-12-14 --confirm=travel_booking_eval   # every Seed List row + eval-kit/ + the check table
npm run check:eval   -- --confirm=travel_booking_eval [--stripe]          # Seed ID | OK/MISSING/MANUAL | details
npm run start:eval                                                        # the backend on the evaluation database
npm run reapply:eval -- --confirm=travel_booking_eval --item=all          # or HOLD-F5, U4, S1, FX1, FX-STALE (comma-separated)
npm run reset:eval   -- --date=2026-12-14 --confirm=travel_booking_eval   # after the evaluation: wipe (reference data kept) and seed again
```

While the official datasets lack Luxor, add `--second-city=frankfurt` to `seed:eval`, `reset:eval` and `check:eval`. It uses the official city Frankfurt for the Luxor rows (A-72; what changes is listed in EVALUATION_DAY.md).

During the slot, also keep `stripe listen --events "payment_intent.succeeded,payment_intent.payment_failed,refund.updated" --forward-to localhost:3000/api/payments/webhook` running.

In `frontend/`, `npm run build:record` saves the full `next build` output to `docs/evaluation/next-build-output.txt` (Seed List row BUILD). Run it on the version being evaluated.

The seed writes `eval-kit/` at the repository root: every account and password, the details for live creation, F7's local and UTC times, the EMPTY search, D, the Stripe PaymentIntents and the upload test files. It is git-ignored: never commit it.

The tests run the same scripts on the in-memory replica set with Stripe faked: `test/e2e/eval-seed.e2e-spec.ts`.
