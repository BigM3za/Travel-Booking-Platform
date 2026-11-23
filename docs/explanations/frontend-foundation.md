# Frontend foundation (Member 1, Milestone 2)

The Next.js app in `frontend/` that every member's pages sit on. It is built in five phases, each merged as its own PR:

1. **Scaffold** (this document so far)
2. Data and auth helpers
3. Layout and UI kit
4. Notifications
5. e2e tests and docs

Each phase adds its section below.

---

## Phase 1: Scaffold

### How it works
- `frontend/` is a Next.js 16 App Router app in TypeScript, with Tailwind CSS 4, React Hook Form + Zod for forms, and Playwright for tests.
  - Every version is pinned in `package.json`.
  - Node 26 is the same version the backend uses. Next 16 needs Node 20.9 or later, so it runs fine.
- **Ports:** the backend stays on **3000**, and the frontend runs on **3001** (`npm run dev`, `npm start`). The backend's `CORS_ORIGINS` already defaults to `http://localhost:3001`.
- **One origin.** `next.config.ts` rewrites two path groups to the backend:
  - `/api/:path*` goes to `${BACKEND_URL}/api/:path*`;
  - `/uploads/:path*` goes to `${BACKEND_URL}/uploads/:path*`.

  So the browser only ever talks to `localhost:3001`. The pure functions behind this live in `lib/config/backend.ts` and are unit-tested.
  - The backend's `httpOnly` login cookies are set and sent on the same origin, with no cross-site cookie problems.
  - Uploaded images load from `/uploads/...` with relative URLs.
- **Settings:** `frontend/.env.example` lists the names. Each member copies it to the git-ignored `frontend/.env.local`.
  - `BACKEND_URL` is server-side only.
  - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is the only setting the browser sees.
- **In-memory backend for development and tests** (`npm run backend:memory`): `frontend/e2e/support/start-backend.mjs` starts the real compiled backend (the same `AppModule` and `configureApp` as production) on a fresh in-memory MongoDB replica set and runs the real seed, so the demo accounts and data exist. Every demo account's password is `Travel2026!`.
  - It sets `NODE_ENV=test`. The backend's ConfigModule then **ignores `backend/.env`**, so it can't pick up the Atlas connection string.
  - It refuses to start unless the database URI is a local `mongodb://127.0.0.1…` server.
  - It removes Stripe and FX keys from its environment, so no external service is called with real keys.
  - It reuses the MongoDB binary already downloaded by the backend tests.
- **Checks:** `npm run lint` (ESLint, Next's Core Web Vitals and TypeScript rules), `npm run typecheck` (`next typegen` then `tsc`), `npm run build` and `npm test`.
  - `npm test` runs unit tests in `tests/unit/` with the Playwright test runner. No browser or server is needed.

### Key decisions and why
| Decision | Why |
|---|---|
| Rewrites (a same-origin proxy) instead of calling `localhost:3000` from the browser | ACC-19 keeps the tokens in httpOnly cookies. On one origin, the browser stores and sends them automatically, and no CORS-with-credentials setup is needed. The backend URL never reaches client code. |
| `cacheComponents` turned **off** (A-64) | Next 16 enables it by default. With it on, `revalidate` and `dynamic` aren't available, so pages wouldn't map one-to-one onto the Static / SSR / ISR / Client strategies the PDF grades and each member must justify. |
| The root layout never reads cookies | Reading cookies in the root layout would make *every* route dynamic, which would break the Static and ISR pages. The current user is loaded per page (server) or by a client provider (Phase 2). |
| System font stack instead of `next/font/google` | No network access needed at build time, which keeps e2e builds reliable. |
| Unit tests on the Playwright runner | Playwright is already in the fixed stack, so no extra test package is needed (CLAUDE.md: no new packages without the leader). |
| A local in-memory backend for every manual check and test | The Atlas database is shared by 8 people. Nobody's experiments, and no test run, may write to it. |
| TypeScript pinned to 6.0 | The same version as the backend. TypeScript 7 is newer than what Next 16's tooling was released with. |

### Likely TA questions
1. **Why does the browser call `localhost:3001/api/...` and not the backend directly?**
   Next.js forwards `/api` and `/uploads` to the backend (rewrites in `next.config.ts`). The browser sees one origin, so the backend's httpOnly cookies are sent automatically and no CORS is needed. Only server code knows `BACKEND_URL`.
2. **Where are the tokens stored on the frontend?**
   Nowhere in JavaScript. They are httpOnly cookies set by the backend; the browser attaches them, and our code can't read them (ACC-19).
3. **How do you make sure tests never touch the shared Atlas database?**
   The test backend runs with `NODE_ENV=test`, which makes the backend ignore `backend/.env`. Its `MONGODB_URI` is a fresh in-memory replica set, and the launcher refuses any URI that isn't local.
4. **Why is Cache Components off?**
   So each page's rendering strategy (Static, SSR, ISR, Client) is explicit and matches the PDF and our route table. See A-64.
5. **What is the only frontend setting the browser can see?**
   `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. A publishable key is meant to be public; secret keys stay in `backend/.env`.
6. **What happens if the backend is down?**
   The proxied request fails, and the page shows an error state instead of crashing (the placeholder home page already shows this; Phase 3 adds the shared error states).
