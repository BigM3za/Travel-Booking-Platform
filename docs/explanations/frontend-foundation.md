# Frontend foundation (Member 1, Milestone 2)

The Next.js app in `frontend/` that every member's pages sit on. It is built in five phases, each merged as its own PR:

1. Scaffold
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

---

## Phase 2: Data and auth

### How it works
**Calling the backend: three helpers, one error type**

| Helper | Where | Cookies | Cache | Use it for |
|---|---|---|---|---|
| `serverFetch` (`lib/api/server-fetch.ts`) | server components, server actions | forwards `access_token` and `refresh_token` from the incoming request | never (`no-store`), so the page is SSR | anything about the logged-in user: bookings, dashboards, notifications |
| `publicFetch` (`lib/api/public-fetch.ts`) | server components | none | `revalidate: n` gives ISR; without it, uncached | public data on Static and ISR pages: posts, public itineraries, authors |
| `apiClient` (`lib/api/api-client.ts`) | client components | the browser attaches them (same origin, `credentials: 'include'`) | never | forms, buttons, anything interactive |

All three helpers:
- take paths as in Swagger without the prefix (`'/notifications'`) and always call `/api/...`. Absolute URLs are refused, so nobody calls the backend URL directly;
- turn every `_id` into `id` at any depth (`normalizeIds`, audit F6), so pages only ever use `id`;
- throw `ApiError { status, code, message, fieldErrors }` built from the backend's error envelope. `fieldErrors` maps dotted paths such as `passengers.0.fullName` to their messages (GEN-02), ready for the form helpers in Phase 3. A request that got no answer is status 0 with `NETWORK_ERROR`.

**Expired logins in the browser (`apiClient`)**

The access cookie lives 15 minutes, and refresh rotates the refresh cookie.
- When a request gets 401 (other than `SESSION_EXPIRED`), apiClient calls `POST /api/auth/refresh` **once** and retries the request **once**.
- Any other request that hits a 401 meanwhile waits for **the same** refresh. A single shared promise does this, because two refreshes with the same old cookie can't both succeed.
- If the session is really over, apiClient:
  - calls `/auth/logout` to clear the stale cookies (a revoked session's cookie would otherwise make even public GETs answer 401);
  - emits `session-expired`;
  - retries once as a guest, so public data still loads.
- `403 PASSWORD_CHANGE_REQUIRED` emits `password-change-required`.

**Expired logins on the server (`proxy.ts`, Next 16's name for middleware)**

Server components can't set cookies, so the proxy does the server-side refresh before the page renders. On every page request it:
- sends a guest who opens a private page to `/login?returnTo=<page>` (ACC-10). The list of private pages, from the work plan, is in `lib/auth/routes.ts`;
- when only the refresh cookie is left, refreshes server to server, forwards the new cookies to the page being rendered, and sends them to the browser with the response. Link prefetches never refresh, so two rotations can't race;
- adds `x-current-path` so server code knows the page for `returnTo` links.

It only checks whether cookies are **present**; it never decodes a token.

**Who is logged in**
- **Server:** `lib/auth/current-user.ts`
  - `getCurrentUser()` calls `GET /api/auth/me` once per request (React `cache`) and returns null for guests.
  - `requireUser()` redirects guests to login, and an account with a temporary password to `/account/password`.
  - `requireRole(...)` redirects other roles to `/forbidden`.
  - `requireModerator('AIRLINE' | 'HOTEL')` also returns the id of the moderator's one provider.
- **Client:** `AuthProvider` (mounted by the root layout through `app/providers.tsx`) loads `/api/auth/me` once.
  - `useAuth()` gives `{ status, user, signedIn, refresh, logout }`.
  - On `session-expired` it becomes a guest and leaves a private page for `/login?returnTo=...`.
- **Role layouts:** `app/admin/layout.tsx`, `app/airline/layout.tsx` and `app/hotel/layout.tsx` call `requireRole`, so every page members add below them is guarded. Members only add `page.tsx` files there.
- **Role homes** (`ROLE_HOME`): user `/`, admin `/admin`, airline moderator `/airline`, hotel moderator `/hotel`.
  - `homeAfterLogin(account, returnTo)` and `safeReturnTo` are ready for Member 2's login page.
  - `safeReturnTo` only accepts a path on this site, so there's no open redirect.
- **`lib/api/pagination.ts`:** `readListParams(searchParams)` reads `page`, `limit` and `sort` from the URL for SSR lists (GEN-05).

**Not working yet: Member 2's cookie path**

The backend still sets the cookies with `Path=/api`, so the browser doesn't send them with page requests. Until Member 2's `Path=/` change is merged, the proxy treats a logged-in user on a private page as a guest, and server-rendered private pages can't see the session. Client-side `/api` calls already work.

The manual check simulated the change by sending the cookies on page requests:
- a user sees their own SSR page;
- a user on `/admin` goes to `/forbidden`, and an admin sees the page;
- an airline moderator on `/hotel` goes to `/forbidden`;
- with only the refresh cookie left, the proxy refreshed and the page rendered for the user (both new cookies came back);
- a reused or fake refresh cookie leads to `/login?returnTo=...`.

### Key decisions and why
| Decision | Why |
|---|---|
| Separate `serverFetch` and `publicFetch` | Reading cookies makes a page dynamic. Pages meant to be ISR/Static (blog posts, public itineraries) must use `publicFetch` without cookies, or they silently become SSR. |
| Refresh in the proxy, not in `serverFetch` | Server components can't set cookies, so a refresh there would rotate the refresh cookie without the browser ever receiving the new one, which would end the session. The proxy runs before rendering and can set cookies on the response. |
| A single shared refresh in `apiClient` | The backend rotates the refresh token. Two parallel refreshes with the same old cookie can't both succeed, so concurrent 401s must wait for one refresh. |
| Role checks in layouts and `/forbidden` (A-65) | One guard covers every page a member adds to `/admin`, `/airline` or `/hotel`. A clear "no access" page is better feedback than a silent redirect (GEN-16). |
| The proxy only checks that cookies are present | ACC-19: our code never reads or decodes tokens. The backend validates them on every call. |
| `normalizeIds` in every helper | The backend mixes `_id` and `id` (audit F6). Changing the backend now would break Swagger demos, so the frontend absorbs the difference in one place. |

### Likely TA questions
1. **How does a server-rendered page know who is logged in, if tokens are httpOnly?**
   The browser sends the cookies with the page request. `serverFetch` forwards those two cookies to `GET /api/auth/me`, and the backend says who it is. Our code never reads the token itself.
2. **What happens when the 15-minute access token expires?**
   In the browser, `apiClient` gets a 401, refreshes once (shared by all waiting requests) and retries. For a page load, `proxy.ts` refreshes before rendering and passes the new cookies both to the page and back to the browser.
3. **Why can't two refreshes run at the same time?**
   Each refresh rotates the refresh token. The second refresh with the old token is rejected, and that request would fail. So `apiClient` keeps one shared refresh promise, and the proxy skips refreshes for link prefetches.
4. **Isn't redirecting in the proxy enough for security?**
   No. It's only convenience: anyone can call the API directly. The backend checks the cookie, role and owner on every request (ACC-11, GEN-13). The proxy, `requireRole` and the role layouts just give users the right page.
5. **How do you stop `returnTo` from sending users to another site?**
   `safeReturnTo` only accepts paths on this site, starting with a single `/`. It rejects `//host`, backslashes, schemes and control characters, and never returns to the login page itself.
6. **How do forms get the backend's field errors?**
   `ApiError.fieldErrors` maps each `details[].field` (a dotted path such as `passengers.0.fullName`) to its messages. Phase 3's form helpers put them next to the matching fields.
7. **Why do some API objects have `_id` and others `id`, and what does the frontend see?**
   Plain Mongo documents use `_id`; the account and booking views use `id`. Every frontend helper normalises to `id`, so page code never has to care.
