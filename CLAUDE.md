# CLAUDE.md: Travel Planning & Booking Platform (Milestone 1 backend, Milestone 2 frontend)

Read this file at the start of every session. These rules apply to all work in this repo.

## Project
University project (GIU Software Project I, Winter 2026), built by a team of 8.
Milestone 1 is the NestJS backend and REST API on MongoDB Atlas. It is graded entirely through Swagger UI.
Deadline: 20 Nov 2026.
Milestone 2 is the Next.js frontend in frontend/, connected to that backend: every role's workflows end to end. Deadline: 11 Dec 2026.

## Who you are working for
Each team member owns one module, defined in docs/team-work-plan.pdf (Members 1 to 8). For Milestone 2, each member's pages, carry-over items and shared pieces are in docs/team-work-plan-m2.pdf.
- The person running the session tells you which member they are. Stay strictly inside that member's scope: their endpoints, rules and deadlines in the work plan.
- If you don't know which member you are working for, ask before doing anything.

## Sources of truth
1. **docs/requirements/ Excel sheet**: AUTHORITATIVE for every business rule, limit and acceptance criterion. If the PDF and the Excel disagree, the Excel wins.
2. **docs/requirements/ project PDF**: architecture, roles, endpoint list (section 8), Git and AI policies.
3. **docs/requirements/ reference datasets** (countries, cities, airports, attractions): seeded with their original identifiers unchanged. Graders use these exact records.
4. **docs/team-work-plan.pdf** (Milestone 1) and **docs/team-work-plan-m2.pdf** (Milestone 2): who owns what, each member's endpoints, pages, rendering strategies and deadlines.
5. **docs/data-model.md** and **docs/contracts/**: the shared design and the agreements between modules. Follow them. If one needs to change, propose the change to the user instead of silently diverging.
6. **docs/requirements/traceability.md**: the live checklist of every requirement ID, its owner and its status.

Never invent requirements. Record every interpretation you make in docs/requirements/assumptions.md.

**Assumption numbers:**
- New assumptions use only your own number block: Member 1 A-61 to A-99, Member 2 A-200+, Member 3 A-300+, Member 4 A-400+, Member 5 A-500+, Member 6 A-600+, Member 7 A-700+, Member 8 A-800+. Existing numbers up to A-60 stay as they are.
- Add new entries at the end of the file. Never add placeholder or "reserved" entries for numbers that belong to someone else.
- Before committing, check that assumptions.md has no duplicate A-numbers. Run this from the repo root in PowerShell; it must print nothing:
  ```powershell
  Select-String -Path docs/requirements/assumptions.md -Pattern '^### (A-\d+):' | ForEach-Object { $_.Matches[0].Groups[1].Value } | Group-Object | Where-Object Count -gt 1 | Select-Object Name, Count
  ```

## Team rules
- Work only inside your member's module folder (backend/src/<module>/). If a change is needed in a shared file (app.module.ts, common/, config, main.ts) or in another member's module, STOP and tell the user, so it goes through the owner or the team leader.
- The Atlas database is shared by 8 people. Never run the seed script, drop or delete collections, or write test data to Atlas. Only Member 1 seeds. Tests always use mongodb-memory-server.
- Before starting work, check that the branch is up to date with the latest develop.

## Stack (fixed)
- NestJS + TypeScript, with feature modules under backend/src/<feature>/
- MongoDB Atlas via Mongoose (MONGODB_URI)
- @nestjs/swagger, class-validator / class-transformer, @nestjs/schedule
- Stripe in test mode only. FXRatesAPI called from the backend only.
- Tests: Jest + supertest + mongodb-memory-server, running as a replica set so transactions work.

## Secrets
- Never read, print, edit or commit .env.
- Keep .env.example up to date with variable NAMES only.
- If you need a new secret or env var, add it to .env.example and tell the user to fill it in.

## Rules for every endpoint
- **Paths:** use the /api prefix. Match the paths in PDF section 8 and the work plan unless there is a documented reason not to.
- **Validation:** DTOs validated by the global ValidationPipe (whitelist, forbidNonWhitelisted, transform).
- **Access control:**
  - Every endpoint has a role guard.
  - Private resources (bookings, itineraries, drafts, profile) have an ownership check.
  - Moderators can only manage their ONE assigned airline or hotel.
- **Swagger:**
  - @ApiTags on every controller.
  - @ApiOperation summary starting with the requirement ID, e.g. "FLT-22: Hold seats".
  - Documented request, response and error schemas, plus cookie auth.
- **Errors and lists:** errors use the single global error shape. Lists use the shared pagination/filter/sort DTO and response envelope.
- **Audit and notifications:** important admin and moderator actions write an audit log entry. Events relevant to a user create an in-app notification. Use the shared services; don't build your own.

## Auth
- JWT lives only in httpOnly, sameSite cookies, secure in production. Never return tokens for client-side storage.
- Hash passwords. Enforce the Excel's password rules, failed-login lockout and session expiry.
- Check account status (suspended or deactivated) on every authenticated request, not only at login.
- Admin accounts are seeded only. There is no admin self-registration.

## Inventory and concurrency (graded heavily)
- Seat holds and room bookings use atomic conditional updates (findOneAndUpdate with the availability condition plus $inc) or MongoDB transactions. Never read, then write.
- A multi-room hotel booking succeeds or fails as one operation, using a transaction.
- Holds expire after the time limit in the Excel and must release inventory. Use a scheduled job plus a check on access. A TTL delete alone does not release inventory.
- Every booking module has a concurrency test: send N parallel requests for fewer available units, and assert that exactly the available number succeed.

## Payments
- Stripe in test mode.
- A booking is confirmed only after payment is verified, through a webhook with signature verification on the raw body.
- Failed or expired payments leave the booking unconfirmed and release inventory.
- Policies must be accepted before payment. Store the acceptance with a timestamp and the policy version or content.
- Refunds follow the policy that applied to the booking.
- Never store card data.
- The payment flow must be demonstrable from Swagger alone, for example by accepting Stripe test payment method IDs such as pm_card_visa and pm_card_chargeDeclined.

## Time
- Store all datetimes in UTC.
- Use each airport's IANA time zone for flight departure and arrival logic and for display fields.

## Scope
- Do mandatory requirements first. Do not implement optional or bonus requirements until the user explicitly asks.
- Never silently stub or fake a feature. If something can't be done properly, stop and tell the user.

## Frontend (Milestone 2)
Read docs/frontend/conventions.md (how to build a page) and docs/frontend/rendering.md (each route's strategy) before writing frontend code.
Next.js 16 differs from older versions (for example, middleware is now `proxy.ts`): read the matching guide in frontend/node_modules/next/dist/docs/ before using a Next.js API (frontend/AGENTS.md).

- **Stack (fixed):** Next.js App Router + TypeScript in frontend/, Tailwind CSS, React Hook Form + Zod, Playwright.
  - No new npm package (UI, state, date, fetch or test library) without the Team Leader's OK. If one seems needed, STOP and tell the user.
- **Folder ownership:**
  - Member 1 owns the shared parts: frontend/app/layout.tsx, the global loading/error/not-found pages, the role layouts (app/admin/layout.tsx, app/airline/layout.tsx, app/hotel/layout.tsx), the providers, components/ui/, components/layout/, lib/, proxy.ts, the config files (next.config.ts, tsconfig, eslint, Playwright) and package.json.
  - Every other member works only in their own route folders (their routes in the Milestone 2 work plan) and components/<their-module>/. A change to a shared file goes through the Team Leader as a small separate PR.
- **Ports:** backend 3000, frontend 3001. Next.js forwards /api and /uploads to the backend, so the browser sees one origin.
  - Client code calls relative /api/... URLs through apiClient.
  - Server code uses serverFetch or publicFetch.
  - Never call BACKEND_URL or localhost:3000 directly from a component.
- **Login state (ACC-19):** only the backend's httpOnly cookies.
  - Never read, decode, store or log a token (no localStorage, sessionStorage or JS-readable cookies).
  - The current user comes from GET /api/auth/me through Member 1's AuthProvider (client) or getCurrentUser() (server).
- **Security:** route protection and form checks are convenience only. The backend still checks every rule, role and owner (PDF 7.2, GEN-13, ACC-11). Never hide a backend error to make a page "work".
- **Every page:**
  - loading, error and empty states (GEN-04, GEN-16);
  - confirmation before delete or cancel (GEN-03);
  - backend field errors shown next to the right fields (GEN-02);
  - works on a phone-sized screen;
  - title and description metadata on public pages;
  - its rendering strategy matches the work plan, with a row and reason in docs/frontend/rendering.md.
- **Secrets:** the only public frontend setting is NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, in frontend/.env.local, never committed. Never read or print frontend/.env.local or backend/.env.
- **Tests:**
  - Each member adds 1 to 3 Playwright tests for their main workflow (npm run e2e). They run against the in-memory, seeded backend and never touch Atlas.
  - Manual checks also use the in-memory backend (npm run backend:memory), never backend/.env or Atlas.
- **Before every PR:** in frontend/, run npm run lint, npm run typecheck, npm run build and npm test, and they must all pass.

## Git workflow
- **Branches:**
  - `main` is for releases only. Never commit to it or merge into it.
  - `develop` is the integration branch.
  - Work on short-lived branches from the latest develop: feature/<REQ-ID>-<short-description>.
- **Commits:**
  - Use Conventional Commits that include requirement IDs, e.g. `feat(flights): FLT-22 add seat hold with expiry`.
  - Make small, coherent commits as you go, not one big commit at the end.
- **Pull requests:** open a PR to develop (via gh if available) with a description listing the requirement IDs. The team leader reviews and merges. Never merge your own PR unless you are Member 1.

## End-of-step checklist (do all of these, then STOP and wait for the user)
1. All tests pass, the server starts, and the new endpoints are visible in Swagger.
2. traceability.md is updated for the requirement IDs you worked on.
3. An honest entry is appended to docs/ai-logs/<member-name>.txt, in the format below. Never write to AI_PROMPTS.txt directly; Member 1 combines the logs before submission.
4. docs/explanations/<module>.md is written or updated. It covers:
   - how the module works, in plain English
   - the key design decisions and why they were made
   - the 5 to 8 questions a TA is most likely to ask, with answers
5. You give the user a short Swagger test script for what you built: which endpoints, in what order, with example bodies.

## AI log entry format
```
================================================
Date: <YYYY-MM-DD>
Student: <name of the member running this session>
Tool: Claude Code
Related Requirement: <IDs>
Prompt:
<the instruction given for this step>
How the output was used:
<what Claude Code generated; reviewed and tested by the student at the checkpoint>
================================================
```
