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
   The proxied request fails, and the page shows an error state instead of crashing (`ErrorState`, `error.tsx` and the pickers' "Try again", added in Phase 3).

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
  - except a server function call (a POST with a `Next-Action` header; a GET with that header is still redirected), which is let through: a redirect is useless to it, and each server function checks the user itself. The account page needs this to refresh cached public pages right after deactivation, when the cookies are gone (A-69);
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
   `ApiError.fieldErrors` maps each `details[].field` (a dotted path such as `passengers.0.fullName`) to its messages. Phase 3's form helpers (`useApiForm`, `applyApiErrors`) put them next to the matching fields.
7. **Why do some API objects have `_id` and others `id`, and what does the frontend see?**
   Plain Mongo documents use `_id`; the account and booking views use `id`. Every frontend helper normalises to `id`, so page code never has to care.

---

## Phase 3: Layout and UI kit

### How it works

**The shell (GEN-14 to GEN-17).** `app/layout.tsx` puts a header, the page (inside `<main id="main">`) and a footer on every route, plus a "Skip to content" link.
- The header is a client component. It asks `useAuth()` who is logged in, so the root layout still never reads cookies and every page keeps its own rendering strategy.
- What each role sees comes from `lib/navigation.ts`:
  - **Guests and travellers:** Flights, Hotels, Explore itineraries, Blog. Guests get Log in (with `returnTo` set to the current page) and Register.
  - **Travellers' own pages** (My itineraries, Flight bookings, Hotel bookings, My posts, Write a post) and everyone's My profile and Change password sit in the account menu.
  - **Admins, airline moderators and hotel moderators** get their own area's screens in a second header row (for example Dashboard, Accounts, New moderator, Providers, Airlines, Hotels, Bookings, Reports and Audit log for an admin).
- On a phone, a menu button opens all of these. Following a link closes it.
- While `/auth/me` is still loading, the account area shows a grey placeholder, and the staff areas show no links instead of briefly showing the public ones.
- Pages start with `PageContainer` (the same width and spacing everywhere) and `PageHeader` (title, description, buttons).

**The UI kit (`components/ui/`).** Members build pages only from these, so everything looks and behaves the same:

| Need | Component |
|---|---|
| Buttons and links that look like buttons | `Button` (variants, `loading`), `ButtonLink` |
| Form controls | `Input`, `Select`, `Textarea`, `Checkbox` |
| Forms with backend field errors (GEN-02) | `useApiForm`, `FormField`, `FormError`, `SubmitButton`, `errorAt`, `applyApiErrors` |
| Ask before delete or cancel (GEN-03) | `ConfirmButton`, `ConfirmDialog` |
| Dialogs and feedback | `Modal` (native `<dialog>`), `useToast()`, `Alert` |
| Loading, empty and error states (GEN-04, GEN-16) | `LoadingState`, `Skeleton`, `EmptyState`, `ErrorState` (with "Try again") |
| Lists (GEN-05) | `Pagination` (links that keep the filters), `TabLinks` (tabs that are URLs), `Tabs` |
| Images (GEN-08) | `ImageUpload` |
| Reference data (GEN-12, FLT-02) | `CountryPicker`, `CityPicker`, `AirportPicker`, `CurrencyPicker` |
| Prices and times (GEN-06) | `Money`, `LocalTime`, `DateOnly` |
| Panels and labels | `Card`, `Badge` |

**Forms and backend errors (GEN-02).**
- `useApiForm` is React Hook Form with the Zod schema, plus error handling.
- When the submit throws an `ApiError`, each `details[].field` path that matches a form field (even `passengers.0.fullName`) is shown under that field, and the first one gets the focus.
- Errors about fields the form doesn't have, or errors that aren't about a field (such as 409 "only 2 seats left"), go to `FormError` at the top. No backend error is ever lost.

**Global pages (GEN-16).**
- `loading.tsx` shows a spinner while a page loads.
- `error.tsx` shows an error with "Try again", which calls Next 16's `retry()`.
- `global-error.tsx` replaces the whole document if the root layout itself breaks.
- `not-found.tsx` is the 404 page, with links to the public pages.

**Home page `/` (GEN-15), Static + Client.**
- The page is built once at build time. Only the search card runs in the browser: Flights and Hotels tabs, checked with Zod.
- A valid search opens `/flights?from=CAI&to=DXB&departureDate=…` or `/hotels?cityId=cairo&checkIn=…`, using the backend's own query names (A-66), so Members 3 and 5 can pass the URL straight to the search endpoints.
- Links to `/explore`, `/blog` and `/itineraries/new`.

**`/ui`.** A development-only page showing every component, including a form where you can watch a backend validation error land on its field. It is a 404 in production.

### Key decisions and why
- **The header is a client component.** If the root layout read the login cookie, every page would become dynamic, including the home page, the blog's ISR pages and the static pages. Reading the user in the browser keeps every page's strategy as the work plan says.
- **Travellers' own pages are in the account menu, and staff screens are in a second row.** Seven traveller links, or nine admin links, don't fit next to the logo on a laptop. The public links stay one click away for everyone, and the footer repeats them.
- **Navigation links only to work-plan routes, checked by a unit test.** This means no dead links appear as pages land, and a renamed route fails the test.
- **No UI library.** The stack rules allow no new packages. Native `<dialog>` already gives the modal its focus trap, Escape and inert background. Native `<select>`s give pickers that are accessible and work well on phones. Tabs, toasts and the menu are small components of our own.
- **Errors at a field the form doesn't have go to the top.** That way a mismatch between a form and its DTO can never hide a backend error (GEN-02, "never hide a backend error").
- **Pagination is plain links.** They work in server components, keep each list server-rendered and shareable, and need no JavaScript.
- **Pickers load each list once per tab.** The lists are tiny and never change at runtime. They are read 50 at a time until the last page, so nothing is cut off if the seed grows. A failed load is forgotten, so "Try again" really refetches.
- **Times use the airport's zone and a fixed locale.** `LocalTime` takes the UTC instant and the airport's IANA zone (A-01). Because the locale is fixed, the server and the browser render the same text.
- **The home page doesn't know today's date until it runs in the browser.** A static page is built on another day, so `useToday()` is empty during prerendering, and the form checks dates against today only when it validates.

### Likely TA questions
1. **How does the header know who is logged in without making every page dynamic?**
   It is a client component using `AuthProvider`, which calls `GET /api/auth/me` from the browser. The root layout never reads cookies, so static and ISR pages stay static.
2. **How does a backend validation error reach the right input?**
   The backend's error has `details: [{ field: 'passengers.0.fullName', messages: [...] }]`. `ApiError.fieldErrors` keeps that map. `applyApiErrors` checks each path against the form's values and calls React Hook Form's `setError` for it, focusing the first one. Anything that doesn't match a field goes to the form's top message.
3. **Where is the "Are you sure?" for deletes and cancellations?**
   `ConfirmButton` opens a dialog that names the action ("Cancel booking"). While the request runs, the dialog can't be closed. If the request fails, the dialog stays open and shows the backend's message.
4. **How is pagination kept in the URL?**
   `Pagination` builds links with `pageHref`, which keeps every other query parameter and drops `page=1`. The server page reads `?page=` with `readListParams`, so the list is server-rendered, bookmarkable and works without JavaScript.
5. **How is a flight time shown in the airport's time zone?**
   `<LocalTime value={departure.at} timeZone={departure.airport.timezone} />` formats the UTC instant with `Intl.DateTimeFormat` in that IANA zone and adds the zone's abbreviation at that date, so daylight saving time is handled. The viewer's own zone is never used.
6. **What stops a 10 MB GIF from being uploaded?**
   `ImageUpload` refuses anything that isn't JPG or PNG, or is larger than 5 MB, before sending it. The backend checks again from the file's first bytes (GEN-08), and its message is shown if the browser check is bypassed.
7. **Is the navigation a security control?**
   No. Hiding links and the proxy redirect are convenience only. `requireRole` in the role layouts and, above all, the backend's guards and ownership checks decide access (GEN-13, ACC-11).
8. **Is the home page responsive?**
   Yes. Every layout uses mobile-first Tailwind classes, tap targets are at least 44 px, the header collapses into a menu below 768 px, and a check on a Pixel 7 viewport found no horizontal scrolling.

---

## Phase 4: Notifications (GEN-01)

### How it works
- **The bell.** Every logged-in role sees a bell in the header (`components/notifications/notification-bell.tsx`), on phones too. Its badge is the `unreadCount` from `GET /api/notifications?unread=true&limit=1`: the backend counts all of the user's unread notifications, not just one page. The badge shows up to 99, then "99+", and the link's accessible name says the number ("Notifications, 2 unread").
- **When the count reloads.** On every page change, when the tab becomes visible again, and right after "Mark as read" (the button fires a `notifications:changed` browser event). There is no timer, so an idle tab sends no requests.
- **The page.** `/notifications` (SSR) reads `GET /api/notifications?page=&unread=` with the user's cookies on every request. It shows the newest first, with an All / Unread tab and pagination in the URL, a "New" badge on unread items, and "Mark as read" (`PATCH /api/notifications/:id/read`), after which the server page re-renders.
- **Links.** `notificationHref` (unit-tested) links booking notifications to `/bookings/flights/<id>` or `/bookings/hotels/<id>` and flight changes to `/flights/<id>`. Refund and account notifications have no page of their own, so they show without a link. The id is URL-encoded, so a malformed id can't change the path.
- **States.** `loading.tsx` (skeletons), `error.tsx` (retry), the backend's own message if the list can't be read, and two empty states: "No notifications yet" and "No unread notifications".

### Key decisions and why
| Decision | Why |
|---|---|
| The bell is a client part of the header | The root layout never reads cookies, so static and ISR pages stay static. The count is per user and is read in the browser. |
| Reload on navigation and focus, no polling | Notifications follow the user's own actions (paying, cancelling) or an admin's. A page change or coming back to the tab catches them without a request every few seconds. |
| The background count uses `auth: 'probe'` | A failed count must never log the user out or move them to another page. The bell keeps its last count, and the page itself shows any error. |
| Mark as read refreshes the server page | The list and count always come from the backend after the change, never from a guess in the browser. |
| No "mark all as read" | The backend has only the per-notification endpoint (PDF section 8); we don't fake a bulk action with a loop of requests. |

### Likely TA questions
1. **Where does the unread count come from?**
   From the backend: `GET /api/notifications` returns `unreadCount` with every page, counted over all of the user's notifications. The browser never counts.
2. **Can a user read or mark someone else's notification?**
   No. The backend only lists the logged-in user's notifications and only marks one if it belongs to them; another id answers 404. The page is also behind `requireUser()` and the proxy, but those are convenience only.
3. **Which events create a notification?**
   Booking confirmed, booking cancelled (with or without a refund), payment failed, refund created or changed, flight schedule change, flight cancelled, account suspended or reactivated, and provider deactivated or reactivated. Each module calls the shared `NotificationsService`.
4. **Why is `/notifications` SSR and not ISR?**
   It is private and changes with every event, so a cached copy would be wrong or, worse, someone else's. It is read with the user's cookies on every request.
5. **How does the bell update right after "Mark as read"?**
   The button fires a `notifications:changed` event in the browser; the bell listens and reloads its count from the backend.
6. **How is it tested?**
   Unit tests for the links and the badge, and a Playwright test where an admin suspends and reactivates a fresh traveller: the traveller sees "2 unread" on the bell, opens the page, marks one as read, and the page, the Unread tab and the bell all show 1.

---

## Phase 5: e2e tests and docs

### How it works
`npm run e2e` (in `frontend/`) runs every member's Playwright browser tests in `e2e/` with one command. Playwright's `webServer` option (`frontend/playwright.config.ts`) starts both apps itself:

1. **Backend on port 3100.** It runs `npm --prefix ../backend run build`, then `e2e/support/start-backend.mjs`, the same launcher as `npm run backend:memory`. It starts the real compiled backend on a fresh in-memory MongoDB replica set and runs the seed. It never reads `backend/.env` and refuses any database that isn't local, so the tests can't touch Atlas.
2. **Frontend on port 3101.** It runs `next build`, then `next start`, with `NEXT_DIST_DIR=.next-e2e` (so the dev build in `.next` is left alone) and `BACKEND_URL=http://localhost:3100`. The `/api` rewrites are fixed at build time, and `serverFetch` reads `BACKEND_URL` at runtime, so both need it.
3. **Playwright** waits until `/api/docs` and the home page answer, then runs the specs against `http://localhost:3101` with 4 workers (2 on CI), keeping a trace and a screenshot of any failure.

The ports differ from dev (3000/3001), so a developer can keep `npm run dev` open while the tests run. Locally, servers already on 3100/3101 are reused, so a second run starts at once.

### Key decisions and why
| Decision | Why |
|---|---|
| A production build, not `next dev` | The tests check what graders run: real rendering strategies (Static, ISR, SSR), real bundling, no dev-only pages (`/ui` is a 404). |
| Separate ports and dist folder | The runner never clashes with a member's running dev servers or overwrites their `.next` build. `.next-e2e`'s type paths are committed in `tsconfig.json`, because Next.js adds them on every build and would otherwise leave a change in the working tree. |
| Fresh seeded database per run, shared by the tests | Starting a database per test would take minutes. Instead every test creates the records it changes with a unique name (conventions.md section 16), so the tests run in parallel and in any order. |
| The tests log in through the API | `page.request.post('/api/auth/login')` stores the real httpOnly cookies in the browser context (ACC-19) in a fraction of a second. Only Member 2's tests use the login form, because the form is what they test. |
| No Stripe keys in the e2e backend | Tests never charge a card or call Stripe. They go up to the payment step; the payment itself is shown live with `stripe listen`. |

### Likely TA questions
1. **Do your browser tests touch the real database?**
   No. The launcher builds a `mongodb://127.0.0.1…` in-memory replica set, checks the URI before starting, sets `NODE_ENV=test` so `backend/.env` is ignored, and deletes the Stripe and FX keys from its environment.
2. **How do you run the tests?**
   `cd frontend && npm run e2e`. It builds the backend and Next.js, starts both, runs every spec and stops them. `npm run e2e -- e2e/<file>.spec.ts` runs one file.
3. **Why doesn't a test break when another test runs at the same time?**
   Each test creates its own records with `randomUUID()` names and never depends on another test's data or order. Inventory tests hold their own rooms or seats.
4. **How do you debug a failing test?**
   The failure keeps a trace in `test-results/`; `npx playwright show-trace` replays every step with the DOM, network calls and console. `--headed` shows the browser.
5. **What do the unit tests cover that the browser tests don't?**
   Pure logic: URL state, schemas, error mapping, formatting, route rules. They run in about a second with `npm test`, without a browser or a server.

## Phase 6: Proxy ECONNRESET fix

### How it works
The browser calls `/api/...` on the frontend's origin, and Next.js forwards each call to the backend (the rewrites in `next.config.ts`). Next.js keeps the backend connection open after each request and reuses it for the next one (HTTP keep-alive), for up to 5 seconds of idle time. Node's HTTP server, which runs the backend, also closed idle connections after 5 seconds by default. So the backend sometimes closed a connection at the exact moment Next.js reused it, and the request failed with `Failed to proxy ... ECONNRESET`, usually "the first call after a short pause" (Member 4 reported it in #98).

`configureApp` (`backend/src/app.setup.ts`) now keeps idle connections open for 65 seconds (`keepAliveTimeout`), with `headersTimeout` one second longer. The client (Next.js) therefore always closes an idle connection first, and never reuses one the server has just closed. Because `configureApp` is shared by `main.ts`, the in-memory e2e backend and the Jest test app, all three behave the same.

### Key decisions and why
| Decision | Why |
|---|---|
| Fix it in the backend server, not in Next.js | The rule is that the server must wait longer than its clients. Turning keep-alive off in Next.js would also hide the error, but it would open a new connection for every API call. |
| 65 s | A common value, well above the 5 s the clients use. `headersTimeout` must be larger than `keepAliveTimeout`, or Node can still cut a reused connection. |
| A regression test | `swagger-entry.e2e-spec.ts` checks both timeouts. It fails without the fix. |

### Likely TA questions
1. **Why did some API calls fail at random with ECONNRESET?**
   The backend and the Next.js proxy both dropped idle connections after 5 seconds, so they could race. Now the backend waits 65 seconds, and the proxy always closes first.
2. **Can it come back?**
   Only if someone lowers the server timeout. The regression test checks that it stays above 5 seconds.

## Phase 7: Release walkthrough

### How it works
`frontend/e2e/release-walkthrough.spec.ts` is the role-by-role walkthrough the work plan asks for before release, written as a Playwright test so it can be repeated after every fix. It has one test per role: guest, traveller, admin, airline moderator and hotel moderator. Each test creates the records it needs through the API (a published post with a tag, a public and a private itinerary, a flight hold and a hotel hold), then opens every page of the work plan that the role can use, on a 375 px screen. For each page it checks that:
- the page answers without an HTTP error, and the role isn't sent to log in or to `/forbidden`;
- it has a heading that isn't a not-found heading (pages with `loading.tsx` stream, so their not-found page can still answer 200);
- no error state is shown in `<main>`;
- nothing scrolls sideways;
- public pages have a title and a description.

It also opens the pages that the role must not use, and checks that guests are sent to `/login?returnTo=` and other roles to `/forbidden`. The checks are soft, so one run lists every broken page.

### Key decisions and why
| Decision | Why |
|---|---|
| One test per role, not one per page | About 65 pages load in about a minute, and a failure names the page and the check. |
| Shallow checks only | The workflows themselves are in each member's spec. This test catches a page that is broken, missing, unprotected or too wide. |
| Checked that it can fail | A missing flight and a page that is too wide both make it fail. |

### Likely TA questions
1. **How do you know every role's pages work before release?**
   `npm run e2e` runs the walkthrough (every page, every role, phone width) together with each member's workflow tests, against the real backend on an in-memory database.
2. **Why wait for the URL when checking a refused page?**
   The role layouts redirect while the page is streaming, so Next.js finishes the redirect in the browser.
