# Frontend conventions: how to build a page

Owner: Member 1 (Team Leader). This is how the frontend in `frontend/` works **today** on `develop`, written from the code, not from the original plan. Read it with [rendering.md](rendering.md) and the frontend section of `CLAUDE.md` before you write a page.

If something here and the code disagree, the code is right and this file is out of date: tell the Team Leader.

Contents:

1. [Ground rules](#1-ground-rules)
2. [Folder ownership](#2-folder-ownership)
3. [Choosing a rendering strategy](#3-choosing-a-rendering-strategy)
4. [Calling the backend: serverFetch, publicFetch, apiClient](#4-calling-the-backend-serverfetch-publicfetch-apiclient)
5. [Login state, auth helpers and role layouts](#5-login-state-auth-helpers-and-role-layouts)
6. [The page frame and the UI kit](#6-the-page-frame-and-the-ui-kit)
7. [Forms with backend field errors](#7-forms-with-backend-field-errors)
8. [Loading, empty and error states](#8-loading-empty-and-error-states)
9. [Confirm before delete or cancel](#9-confirm-before-delete-or-cancel)
10. [Lists: pagination, tabs, filters in the URL](#10-lists-pagination-tabs-filters-in-the-url)
11. [Image upload](#11-image-upload)
12. [Pickers: country, city, airport, currency](#12-pickers-country-city-airport-currency)
13. [Formatting money, dates and times](#13-formatting-money-dates-and-times)
14. [SEO metadata](#14-seo-metadata)
15. [Phone-sized screens](#15-phone-sized-screens)
16. [Tests: unit and Playwright](#16-tests-unit-and-playwright)
17. [Worked example: the /notifications page](#17-worked-example-the-notifications-page)
18. [PR checklist](#18-pr-checklist)

---

## 1. Ground rules

- **Stack is fixed:** Next.js 16 App Router + TypeScript, Tailwind CSS 4, React Hook Form + Zod, Playwright. **No new npm package** without the Team Leader's OK.
- **Next.js 16 is not the Next.js you remember.** Middleware is `proxy.ts`. `params` and `searchParams` are Promises (`await` them). Error boundaries get `retry` (not `reset`). Check `frontend/node_modules/next/dist/docs/` before using an API.
- **Ports:** backend 3000, frontend 3001. `next.config.ts` forwards `/api/*` and `/uploads/*` to the backend, so the browser sees one origin and the httpOnly cookies just work.
- **Never touch a token** (ACC-19). No `localStorage`, `sessionStorage`, `document.cookie` or decoding JWTs. The login state comes only from `GET /api/auth/me`.
- **Never call the backend URL directly.** No `fetch('http://localhost:3000/...')`, no `BACKEND_URL` in a component. Use the three helpers in section 4.
- **The backend is the security.** Route protection, hidden buttons and form checks are conveniences (PDF 7.2, GEN-13, ACC-11). Never hide or swallow a backend error to make a page "work".
- **Ids are `id`.** The API helpers turn every `_id` into `id` (`lib/api/normalize.ts`). Never write `_id` in frontend code.
- **Local checks use the in-memory backend only:** `npm run backend:memory` (fresh, seeded, never Atlas). Never use `backend/.env` or Atlas, not even to log in.

## 2. Folder ownership

| Path | Owner | Notes |
| --- | --- | --- |
| `app/layout.tsx`, `app/providers.tsx`, `app/page.tsx` (home) | Member 1 | Root layout never reads cookies, so every route keeps its own strategy. |
| `app/loading.tsx`, `app/error.tsx`, `app/global-error.tsx`, `app/not-found.tsx`, `app/forbidden/` | Member 1 | Global fallbacks. Add your own `loading.tsx` / `error.tsx` in your route folders. |
| `app/admin/layout.tsx`, `app/airline/layout.tsx`, `app/hotel/layout.tsx` | Member 1 | Role layouts. Members add pages **inside** these folders. |
| `app/notifications/` | Member 1 | |
| `components/ui/`, `components/layout/`, `components/home/` | Member 1 | The UI kit, header, footer, page frame. |
| `lib/` (all of it), `proxy.ts` | Member 1 | API helpers, auth, formatting, navigation. |
| `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `playwright*.config.ts`, `package.json`, `package-lock.json` | Member 1 | |
| `e2e/support/` | Member 1 | The in-memory backend launcher. |
| Your routes (Milestone 2 work plan, your section) | You | e.g. Member 4: `app/flights/[id]/book/`, `app/bookings/flights/`. |
| `components/<your-module>/` | You | Module types, components, schemas, pure helpers. |
| `e2e/<your-module>-*.spec.ts`, `tests/unit/<your-module>-*.test.ts` | You | |
| `docs/frontend/rendering.md` | Shared | Add **your own section** with one row per route. Don't edit other members' rows. |

Need a change in a Member 1 file (a new nav link, a new UI kit prop, a shared type)? Stop and ask the Team Leader. It goes in as a small separate PR. Don't edit it inside your feature PR.

Module-specific types live in your own folder (for example `components/hotels/types.ts`). Only types used by several members go in `lib/api/types.ts`.

## 3. Choosing a rendering strategy

Use the strategy in your route table in the work plan, and add a row with the reason to `rendering.md`. You must be able to defend it in the discussion.

| Strategy | When | How you get it |
| --- | --- | --- |
| **SSR** | Private data, or public data that changes with every request (search results, availability) | Call `serverFetch`, `requireUser()`/`requireRole()`, or `publicFetch` **without** `revalidate`. Any of these makes the page dynamic. |
| **ISR** | Public pages that may be a little stale (published posts, public itineraries, author pages) | `publicFetch(path, { revalidate: 60 })` and `export const revalidate = 60;` |
| **Static** | Same HTML for everyone (login, register shells) | No request-time data in the server component. |
| **+ Client** | Any of the above plus interactive parts | A `'use client'` component inside the server page, which calls `apiClient`. |

A Static or ISR page **without** dynamic params is rendered during `next build`, so the backend must be running at build time. Pages with `[id]` render on first request instead.

## 4. Calling the backend: serverFetch, publicFetch, apiClient

| Helper | File | Runs in | Cookies | Cache | Use for |
| --- | --- | --- | --- | --- | --- |
| `serverFetch` | `lib/api/server-fetch.ts` | server components, server actions | forwards `access_token` + `refresh_token` only | never (`no-store`) | anything about the logged-in user |
| `publicFetch` | `lib/api/public-fetch.ts` | server components | **none** | `revalidate` seconds (ISR), or none | public data, Static/ISR pages |
| `apiClient` | `lib/api/api-client.ts` | client components | browser sends them | never | interactive actions: submit, delete, mark read, upload |

All three:

- take the path **as in Swagger, without `/api`**: `'/flight-bookings'`, `` `/hotels/${id}` ``. Full URLs are refused.
- take `query` as an object. `undefined`, `null` and `''` are skipped, arrays repeat the key, and `Date`s become ISO strings.
- return the JSON body with every `_id` renamed to `id`. A 204 gives `undefined`.
- throw an **`ApiError`** on failure (`lib/api/errors.ts`).

```ts
// Server component
const booking = await serverFetch<FlightBooking>(`/flight-bookings/${id}`, { notFoundOn404: true });
const post = await publicFetch<Post>(`/posts/${id}`, { revalidate: 60, notFoundOn404: true });

// Client component
await apiClient.post(`/flight-bookings/${id}/cancel`);
await apiClient.patch('/accounts/me', { body: values });
const page = await apiClient.get<Paginated<Flight>>('/flights/search', { query: { from: 'CAI', to: 'DXB' } });
await apiClient.upload(`/posts/${id}/images`, file); // multipart, field "image"
```

`notFoundOn404: true` turns a backend 404 into the route's `not-found` page.

### ApiError

```ts
error.status        // HTTP status; 0 when there was no answer (NETWORK_ERROR)
error.code          // backend code: VALIDATION_FAILED, SEATS_UNAVAILABLE, NOT_FOUND... Branch on this.
error.message       // always safe to show to the user
error.fieldErrors   // { 'passengers.0.fullName': ['...'] }: used by the form helpers
error.isUnauthorized / isForbidden / isNotFound
```

- Use `isApiError(e)` to check the type, and `errorMessage(e)` to get a message that is always safe to show.
- **Never branch on message text.** Use `code`.

### Session handling (you don't write any of this)

- `apiClient`: on a 401 it refreshes **once** (single-flight, shared by all requests waiting) and retries. If the session is really over, it clears the cookies, the `AuthProvider` sends the user to `/login?returnTo=...`, and the request retries once as a guest. A 403 `PASSWORD_CHANGE_REQUIRED` sends the user to `/account/password`.
- `proxy.ts`: before a page renders, if the access cookie is gone but the refresh cookie isn't, it refreshes server to server. A 401 from `serverFetch` therefore means the session is really over.

`serverFetch` and `publicFetch` import `'server-only'`: importing them in a `'use client'` file is a build error, by design.

## 5. Login state, auth helpers and role layouts

### Server components (`lib/auth/current-user.ts`)

```ts
const user = await requireUser();                         // guest -> /login?returnTo=<this page>; temp password -> /account/password
const admin = await requireRole('ADMIN');                 // other roles -> /forbidden
const traveller = await requireRole('USER');
const { user, providerId } = await requireModerator('HOTEL'); // the ONE hotel this moderator manages (ACC-13)
const maybeUser = await getCurrentUser();                 // null for guests; never redirects
```

- They call `GET /api/auth/me` **once per request** (React `cache`), so calling them in a layout and again in a page costs nothing.
- Calling them makes the page SSR.

### Client components (`lib/auth/auth-provider.tsx`)

```tsx
const { user, status, signedIn, refresh, logout } = useAuth();
// status: 'loading' | 'authenticated' | 'guest'
```

The root layout mounts the provider. Use `useAuth()` to show or hide UI. Never use it to decide what data the user may see: the backend decides that.

### Role layouts

| Folder | Layout check | Who gets in |
| --- | --- | --- |
| `app/admin/` | `requireRole('ADMIN')` | admins |
| `app/airline/` | `requireRole('AIRLINE_MODERATOR')` | airline moderators |
| `app/hotel/` | `requireRole('HOTEL_MODERATOR')` | hotel moderators |

- **Still call the helper in your page.** A layout is not re-rendered on every client navigation, so the page must also check what it needs. It is cached, so it's free.
- Moderator pages call `requireModerator('AIRLINE' | 'HOTEL')`, which gives them `providerId` for their API calls. Never let a moderator pick a provider id from the URL.

### Which paths need a login (`lib/auth/routes.ts`)

`isProtectedPath()` is used by `proxy.ts` (guest → login) and by the `AuthProvider` (session expiry). Private paths:

- the sections `/account`, `/admin`, `/airline`, `/hotel`, `/bookings`, `/checkout`, `/itineraries` and `/notifications`;
- `/blog/new`, `/blog/mine` and `/blog/[id]/edit`;
- `/flights/[id]/book` and `/hotels/[id]/book`.

Everything else is public. Is a route missing or wrong? Tell the Team Leader. Don't work around it.

After login, Member 2's login page sends users to `homeAfterLogin()`: a safe `returnTo`, otherwise the role's home (`/`, `/admin`, `/airline`, `/hotel`).

## 6. The page frame and the UI kit

Every page starts with the frame from `components/layout/page.tsx`:

```tsx
<PageContainer>              {/* width="narrow" for forms, "prose" for reading, default for lists */}
  <PageHeader title="My flight bookings" description="..." actions={<ButtonLink href="/flights">Book</ButtonLink>} />
  ...
</PageContainer>
```

The UI kit is in `components/ui/`. Open `/ui` in dev to see every component live (that page is dev-only).

| Need | Use |
| --- | --- |
| Buttons and links that look like buttons | `Button` (`variant` primary/secondary/danger/ghost, `size`, `loading`), `ButtonLink` |
| Inputs | `Input`, `Select`, `Textarea`, `Checkbox` (`components/ui/input.tsx`) |
| Form layout and errors | `useApiForm`, `FormField`, `FormError`, `SubmitButton`, `errorAt` (section 7) |
| Boxes and labels | `Card`, `CardTitle`, `Badge` (tones neutral/primary/success/warning/danger), `Alert` |
| Dialogs | `Modal`, `ConfirmDialog`, `ConfirmButton` (section 9) |
| Feedback after an action | `useToast()` → `toast.success / error / info` |
| States | `LoadingState`, `Skeleton`, `EmptyState`, `ErrorState` (section 8) |
| Lists | `Pagination`, `TabLinks` (URL tabs), `Tabs` (in-page tabs) |
| Uploads, pickers, formatting | `ImageUpload`, `CountryPicker` / `CityPicker` / `AirportPicker` / `CurrencyPicker`, `Money` / `LocalTime` / `DateOnly` |
| Date inputs | `useToday()` for `min={today}` (undefined on the server, by design) |

Use the design tokens in `globals.css` (`text-muted`, `bg-surface`, `text-danger`, `border-border`...) rather than raw colours, so every page looks the same.

## 7. Forms with backend field errors

GEN-02: the backend's field errors must appear **next to the right field**. `useApiForm` (`components/ui/form.tsx`) does this for you.

```tsx
'use client';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter the room name'),
  capacity: z.coerce.number().int().min(1, 'At least 1 guest'),
  description: z.string().max(1000).optional(),
});

export function RoomForm({ hotelId }: { hotelId: string }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema,
    defaultValues: { name: '', capacity: 2, description: '' }, // EVERY field needs a default
    onSubmit: async (values) => {
      await apiClient.post(`/hotels/${hotelId}/rooms`, { body: values }); // a thrown ApiError is mapped for you
      toast.success('Room created');
      router.push('/hotel/rooms');
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <FormField label="Name" error={errorAt(errors, 'name')} required>
        <Input {...form.register('name')} />
      </FormField>
      <FormField label="Capacity" error={errorAt(errors, 'capacity')} required>
        <Input type="number" min={1} {...form.register('capacity')} />
      </FormField>
      <FormField label="Description" error={errorAt(errors, 'description')}>
        <Textarea {...form.register('description')} />
      </FormField>
      <SubmitButton form={form}>Create room</SubmitButton>
    </form>
  );
}
```

How the mapping works (`lib/forms/api-errors.ts`):

- A backend error whose path (`passengers.0.fullName`) exists in the form values goes under that field, and the first one gets the focus. **This is why every field needs a default value**, even `''` or `undefined`.
- Anything else goes to `<FormError>` at the top: a field the form doesn't have, or a non-field error such as 409 `SEATS_UNAVAILABLE`. **No error is ever hidden.**
- If your form names a field differently from the backend, pass `fieldMap: { backendPath: 'formField' }`.
- Submitting outside `useApiForm`? Call `applyApiErrors(error, form)` in your `catch`.
- Controlled inputs (pickers, custom widgets) use RHF's `Controller` (see section 12).

Zod checks in the browser are only a convenience. **Mirror** the backend's rules (lengths, ranges, infant ≤ adult); never add a rule the backend doesn't have.

## 8. Loading, empty and error states

GEN-04 and GEN-16: every page has all three.

**Loading.** Put a `loading.tsx` next to your `page.tsx`:

```tsx
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading your bookings…" />
      <Skeleton className="h-40" />
    </PageContainer>
  );
}
```

In client components, show `<LoadingState>` or a `loading` button while a request runs.

**Empty.** Check the list and say what to do next:

```tsx
if (data.items.length === 0) {
  return <EmptyState title="No bookings yet" description="Your trips will appear here." action={<ButtonLink href="/flights">Search flights</ButtonLink>} />;
}
```

Remember the "page 5 of a list that now has 2 pages" case: `total > 0` but `items` is empty. Offer a link to page 1.

**Error.** There are two layers.

1. **Expected API errors** (a search the backend rejects, a 403, a list that failed): catch them in the server page and render `<ErrorState>` **with the message as a string**, so the user sees the backend's own words. In production, Next.js replaces server error messages with a generic one before they reach `error.tsx`. An `ApiError` object can't be passed to a client component either.

   ```tsx
   let data: Paginated<Room>;
   try {
     data = await serverFetch<Paginated<Room>>(`/hotels/${providerId}/rooms`, { query: { page } });
   } catch (error) {
     if (isApiError(error) && error.isNotFound) notFound();
     return <ErrorState title="We couldn't load your rooms" message={errorMessage(error)} />;
   }
   ```

2. **Anything unexpected** falls through to an `error.tsx` boundary: yours if you add one, else the global `app/error.tsx`. An `error.tsx` must be `'use client'`. In Next.js 16, use the **`retry`** prop: it re-fetches the server data. `reset` only re-renders, without re-fetching.

   ```tsx
   'use client';
   import { PageContainer, PageHeader } from '@/components/layout/page';
   import { ErrorState } from '@/components/ui/error-state';

   export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
     return (
       <PageContainer>
         <PageHeader title="We couldn't load this page" />
         <ErrorState error={error} onRetry={retry} />
       </PageContainer>
     );
   }
   ```

In client components: `<ErrorState error={error} onRetry={load} />`. After an action, show `toast.error(errorMessage(error))`.

## 9. Confirm before delete or cancel

GEN-03: every delete, cancel, suspend, deactivate or reset asks first.

```tsx
<ConfirmButton
  title="Cancel this booking?"
  description={<>You will get <Money amount={preview.refundAmount} /> back under the airline's policy.</>}
  confirmLabel="Cancel booking"
  successMessage="Booking cancelled"
  onConfirm={async () => {
    await apiClient.post(`/flight-bookings/${id}/cancel`);
    router.refresh();
  }}
>
  Cancel booking
</ConfirmButton>
```

- While `onConfirm` runs, the dialog shows a spinner and can't be closed.
- If it throws, the backend's message is shown **inside** the dialog. It never disappears silently.
- The close button says "Go back" by default, not "Cancel", which would be confusing next to "Cancel booking".
- `confirmLabel` says what happens ("Delete room"), never "OK".
- Need extra input, such as a reason? Pass it as `children`.
- To control the open state yourself, use `<ConfirmDialog open onClose ...>`.
- After the action, call `router.refresh()` so the server-rendered data updates.

## 10. Lists: pagination, tabs, filters in the URL

List state (page, sort, filters, tab) lives **in the URL**, so a list is server-rendered, shareable, and works without JavaScript. Every backend list answers with `Paginated<T>`: `{ items, page, limit, total, totalPages }` (10 per page by default, at most 50).

```tsx
export default async function Page({ searchParams }: PageProps<'/blog'>) {
  const params = await searchParams;
  const { page, sort } = readListParams(params);             // safe defaults for bad values
  const q = firstParam(params.q);
  const data = await publicFetch<Paginated<Post>>('/posts', { query: { page, sort, q } });
  return (
    <>
      {/* ...items... */}
      <Pagination page={data.page} totalPages={data.totalPages} pathname="/blog" searchParams={params} />
    </>
  );
}
```

- `Pagination` keeps every other query parameter and drops `page=1`. On phones it shows "Page 2 of 7".
- **Tabs that are separate lists** (Upcoming / Past / Cancelled): use `<TabLinks items={[{ href, label, active }]} />`. Each tab is a URL.
- **Tabs that switch content on one page:** use `<Tabs>`.
- **Filter forms:** a client form that `router.push()`es a new query string (see `components/hotels/hotel-search-form.tsx`, or `lib/search.ts` for the home search). Don't keep filters in React state only.

## 11. Image upload

GEN-08: JPG or PNG, at most 5 MB.

```tsx
<ImageUpload
  endpoint={`/hotels/${providerId}/images`}
  label="Add a photo"
  hint="Up to 5 photos."
  onUploaded={() => router.refresh()}
/>
```

- It checks the type and size in the browser (`lib/upload/image.ts`), shows a preview, and posts multipart under the backend's field name `image`.
- The backend checks again. Its message (wrong type, too large, photo limit, not your hotel) appears under the field.
- To show an uploaded image, use a plain `<img src={url} alt="..." loading="lazy">`. URLs under `/uploads/...` are same-origin through the rewrite. `next/image` would need the backend host configured, so don't use it.
- Deleting an image is a delete: wrap it in `ConfirmButton`.

## 12. Pickers: country, city, airport, currency

`components/ui/pickers.tsx`. Native `<select>`s loaded from the reference endpoints, cached once per tab:

| Picker | Value (what the backend expects) | Filter prop |
| --- | --- | --- |
| `CountryPicker` | ISO code `"EG"` | none |
| `CityPicker` | city id (`cityId`) | `countryCode` |
| `AirportPicker` | IATA code `"CAI"` | `countryCode` |
| `CurrencyPicker` | ISO 4217 `"USD"` | none |

With React Hook Form, use a `Controller`, because the options arrive after the first render:

```tsx
<Controller
  name="from"
  control={form.control}
  render={({ field }) => (
    <FormField label="From" error={errorAt(form.formState.errors, 'from')} required>
      <AirportPicker {...field} placeholder="Choose an airport" />
    </FormField>
  )}
/>
```

A failed load shows its own error and a retry inside the picker. Need the raw lists on the server? Use `fetchAllPages` from `lib/api/reference.ts` with `publicFetch` and a long `revalidate` (Member 4's `app/bookings/flights/page.tsx` does this for airport zones).

## 13. Formatting money, dates and times

GEN-06, in `components/ui/format.tsx` (server-compatible):

```tsx
<Money amount={cabin.totalPrice} />                                                 // EGP 520.00 (PLATFORM_CURRENCY, lib/config/currency.ts)
<LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} /> // Mon, 10 Jun 2030, 08:00 EEST
<LocalTime value={x} timeZone="Asia/Dubai" style="time" />                          // 09:00 GST
<DateOnly value={booking.checkIn} />                                                // Mon, 10 Jun 2030
```

- **Flight times are always shown in the airport's IANA zone**, with the zone abbreviation, whatever the viewer's zone. Pass the UTC instant, not the backend's pre-formatted `local` string.
- **Calendar dates** (check-in, itinerary days) are `YYYY-MM-DD` and use `DateOnly`. They are never shifted by a zone.
- Plain-string helpers for attributes, labels and tests are in `lib/format/` (`formatMoney`, `formatInZone`, `formatDateOnly`, `formatDuration`, `addDays`, `todayIn`).
- Locales are fixed (`en-US` money, `en-GB` dates), so the server and the browser render the same text.

## 14. SEO metadata

Public pages need a title and a description. The root layout sets the template `%s · Travel Planning & Booking`, so you only give the page part.

```tsx
// Fixed
export const metadata: Metadata = {
  title: 'Explore itineraries',
  description: 'Browse public trip plans by country, city and length, and clone one to start your own.',
};

// From data
export async function generateMetadata({ params }: PageProps<'/blog/[id]'>): Promise<Metadata> {
  const { id } = await params;
  const post = await publicFetch<Post>(`/posts/${id}`, { revalidate: 60, notFoundOn404: true });
  return { title: post.title, description: post.excerpt };
}
```

- `generateMetadata` and the page should use the **same** fetch: same path and options, so Next.js de-duplicates it.
- Private pages need only a `title`.
- Hidden or unpublished content must 404 for the public (`notFoundOn404`), so its title doesn't leak either.

## 15. Phone-sized screens

Every page must work at 375 px wide.

- Design mobile-first: one column by default, then `sm:`/`md:` for more. For example `grid gap-4 md:grid-cols-2`, or `flex flex-col sm:flex-row`.
- Wide tables: wrap them in `overflow-x-auto`, or show cards on phones and a table from `md:` up.
- Tap targets at least 40 px (the kit's buttons, tabs and pagination already are).
- Check in the browser's device toolbar (iPhone SE) before opening the PR.

## 16. Tests: unit and Playwright

### Unit tests: `npm test`

- Fast tests of **pure logic** (URL state, schemas, mappers), with no browser and no server.
- Location: `tests/unit/<your-module>-*.test.ts`, run with the Playwright test runner (`playwright.unit.config.ts`). There is no Jest in the frontend.
- Keep logic out of components (for example `components/<module>/*-utils.ts`) so you can test it here.

```ts
import { expect, test } from '@playwright/test';
import { notificationHref } from '../../components/notifications/notification-link';

test('links a flight booking notification to its booking', () => {
  expect(notificationHref({ resourceType: 'FLIGHT_BOOKING', resourceId: 'b1' })).toBe('/bookings/flights/b1');
  expect(notificationHref({ resourceType: 'REFUND', resourceId: 'r1' })).toBeNull();
});
```

### Playwright end-to-end tests: `npm run e2e`

Each member adds **1 to 3** browser tests for their main workflow in `e2e/<your-module>-*.spec.ts`.

What the runner does (`playwright.config.ts`): it builds the backend, starts it on an **in-memory, freshly seeded** database (`e2e/support/start-backend.mjs`, port 3100), builds Next.js into `.next-e2e` (your dev build in `.next` is untouched) and starts it on port 3101, then runs Playwright against it. **It never touches Atlas.** The ports differ from dev, so `npm run dev` can keep running.

```bash
cd frontend
npm run e2e                                  # everything (the first run builds both apps: a few minutes)
npm run e2e -- e2e/notifications.spec.ts     # one file
npm run e2e -- --headed -g "unread tab"      # watch one test in the browser
```

- Needs `npm ci` in `backend/` and `frontend/`, and the Playwright browser once: `npx playwright install chromium`.
- Locally, servers already running on 3100/3101 are reused, so a second run starts at once. Stop them (Ctrl+C) after changing code, so the next run rebuilds.
- The in-memory backend uses the same MongoDB binary as the backend tests. If it is missing and the download is slow, point it at an installed `mongod`: `MONGOMS_SYSTEM_BINARY="C:/Program Files/MongoDB/Server/<version>/bin/mongod.exe" npm run e2e` (PowerShell: `$env:MONGOMS_SYSTEM_BINARY = "..."` first).
- A failed test keeps a trace and a screenshot in `test-results/`; open the trace with `npx playwright show-trace <file>`.

Rules:

- Use **relative URLs** (`page.goto('/notifications')`). The runner sets `baseURL`.
- **Seeded accounts** (password `Travel2026!`, or `process.env.E2E_SEED_PASSWORD`):
  - travellers `user1@travel.test`, `user2@travel.test`, `user3@travel.test`
  - admins `admin1@travel.test`, `admin2@travel.test`
  - airline moderators `mod.asw@travel.test`, `mod.fga@travel.test`, `mod.spx@travel.test`
  - hotel moderators `mod.nile-garden@travel.test`, `mod.palm-creek@travel.test`, `mod.rue-lumiere@travel.test`, `mod.thames-corner@travel.test`
- **Log in through the API**, not the login form (that's Member 2's test): `page.request.post('/api/auth/login', { data: { email, password } })`. The cookies land in the page's context.
- **Create what you change.** Tests share one database and run in parallel, so give new records a unique name (`randomUUID()`), and don't depend on another test's data or on order.
- **Find elements as a user would:** `getByRole`, `getByLabel`, `getByText`. Never use CSS classes. Server-rendered forms may briefly exist twice during hydration, so use `.filter({ visible: true })` (as Member 2's tests do).
- **Assert outcomes:** the URL, a visible message, the new row. Don't wait with `waitForTimeout`.
- Stripe: the e2e backend has no Stripe keys. Test checkout up to the payment step. Payment itself is demonstrated live with `stripe listen`.

See section 17 for a complete example.

## 17. Worked example: the /notifications page

A complete page, from the work plan's Member 1 row: **`/notifications`, SSR, GEN-01**. The page is now in the repo; the real files add the header bell, a `notifications:changed` event for it and a unit-tested badge helper, and are worth reading next to this simplified version. It shows all of a user's notifications with an All / Unread tab, pagination, and "Mark as read". It uses only the backend endpoints that exist:

- `GET /api/notifications?page=&unread=`, which answers `NotificationPage` (the list envelope plus `unreadCount`);
- `PATCH /api/notifications/:id/read`.

Files:

```
frontend/
  app/notifications/page.tsx                 SSR page (server component)
  app/notifications/loading.tsx              loading state
  app/notifications/error.tsx                error boundary
  components/notifications/notification-link.ts   pure helper (unit-tested)
  components/notifications/mark-read-button.tsx   client action
  tests/unit/notifications-link.test.ts      unit test (section 16)
  e2e/notifications.spec.ts                  Playwright test
docs/frontend/rendering.md                   one row
```

### `components/notifications/notification-link.ts`

```ts
// Owner: Member 1. GEN-01: where a notification links to. Pure, so it is unit-tested.
import type { Notification } from '@/lib/api/types';

/** The page for a notification's resource, or null when there is no page for it. */
export function notificationHref(link: Notification['link']): string | null {
  if (!link) return null;
  switch (link.resourceType) {
    case 'FLIGHT_BOOKING':
      return `/bookings/flights/${link.resourceId}`;
    case 'HOTEL_BOOKING':
      return `/bookings/hotels/${link.resourceId}`;
    case 'FLIGHT':
      return `/flights/${link.resourceId}`;
    default:
      return null; // REFUND, USER...: shown without a link
  }
}
```

### `components/notifications/mark-read-button.tsx`

```tsx
'use client';
// Owner: Member 1. GEN-01: mark one notification as read, then re-render the server page.
// Not destructive, so no confirmation (GEN-03 is for delete and cancel).
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';

export function MarkReadButton({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();

  async function markRead() {
    setSaving(true);
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      startTransition(() => router.refresh()); // the list and unread count come from the server again
    } catch (error) {
      toast.error(errorMessage(error)); // never swallow the backend's message
    } finally {
      setSaving(false);
    }
  }

  return (
    <Button variant="secondary" size="sm" loading={saving || refreshing} onClick={markRead}>
      Mark as read
    </Button>
  );
}
```

### `app/notifications/page.tsx`

```tsx
// Owner: Member 1. GEN-01: all my notifications, newest first, with an All / Unread tab and "Mark as read".
// SSR: private data read with the user's cookies on every request (never cached). The tab and the page live
// in the URL (?filter=unread&page=2), so the list is shareable and the tabs and pagination are plain links.
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LocalTime } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { MarkReadButton } from '@/components/notifications/mark-read-button';
import { notificationHref } from '@/components/notifications/notification-link';
import { errorMessage } from '@/lib/api/errors';
import { firstParam, readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { NotificationPage } from '@/lib/api/types';
import { requireUser } from '@/lib/auth/current-user';

// Private page: a title is enough (no description needed for search engines).
export const metadata: Metadata = { title: 'Notifications' };

const PATH = '/notifications';

export default async function NotificationsPage({ searchParams }: PageProps<'/notifications'>) {
  // Every role has notifications. Guests go to /login?returnTo=/notifications (proxy.ts + requireUser).
  await requireUser();

  const params = await searchParams;
  const unreadOnly = firstParam(params.filter) === 'unread';
  const { page } = readListParams(params);

  let data: NotificationPage;
  try {
    data = await serverFetch<NotificationPage>('/notifications', {
      query: { page, unread: unreadOnly ? true : undefined },
    });
  } catch (error) {
    // Expected API errors are shown with the backend's own message (section 8).
    return (
      <PageContainer>
        <PageHeader title="Notifications" />
        <ErrorState title="We couldn't load your notifications" message={errorMessage(error)} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <PageHeader
        title="Notifications"
        description={data.unreadCount === 0 ? 'You are all caught up.' : `${data.unreadCount} unread`}
      />
      <TabLinks
        label="Notification filter"
        className="mb-5"
        items={[
          { href: PATH, label: 'All', active: !unreadOnly },
          { href: `${PATH}?filter=unread`, label: `Unread (${data.unreadCount})`, active: unreadOnly },
        ]}
      />

      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState title="Nothing on this page" action={<Link href={PATH} className="text-primary underline">Go to the first page</Link>} />
        ) : (
          <EmptyState
            title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
            description="Booking confirmations, cancellations, refunds and moderation decisions will appear here."
          />
        )
      ) : (
        <>
          <ul className="space-y-3">
            {data.items.map((n) => {
              const href = notificationHref(n.link);
              return (
                <li key={n.id}>
                  <Card className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {href ? <Link href={href} className="hover:underline">{n.title}</Link> : n.title}
                        {n.readAt === null && <Badge tone="primary">New</Badge>}
                      </p>
                      <p className="mt-1 text-sm text-muted">{n.message}</p>
                      <p className="mt-1 text-xs text-subtle">
                        <LocalTime value={n.createdAt} timeZone="UTC" />
                      </p>
                    </div>
                    {n.readAt === null && <MarkReadButton id={n.id} />}
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname={PATH} searchParams={params} label="Notification pages" />
        </>
      )}
    </PageContainer>
  );
}
```

### `app/notifications/loading.tsx`

```tsx
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading your notifications…" />
      <div className="space-y-3">
        <Skeleton className="h-20" />
        <Skeleton className="h-20" />
      </div>
    </PageContainer>
  );
}
```

### `app/notifications/error.tsx`

```tsx
'use client';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function NotificationsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load your notifications" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
```

### `e2e/notifications.spec.ts`

```ts
import { expect, test } from '@playwright/test';

const password = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';

test('a guest is sent to log in and comes back to their notifications', async ({ page }) => {
  await page.goto('/notifications');
  await expect(page).toHaveURL(/\/login\?returnTo=%2Fnotifications$/);
});

test('a traveller sees their notifications with the unread tab', async ({ page }) => {
  expect((await page.request.post('/api/auth/login', { data: { email: 'user1@travel.test', password } })).ok()).toBeTruthy();
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await page.getByRole('link', { name: /^Unread/ }).click();
  await expect(page).toHaveURL(/filter=unread/);
});
```

### Row in `docs/frontend/rendering.md`

```md
| `/notifications` | SSR | Private, changes whenever a booking, refund or moderation event happens, so it is read with the user's cookies on every request and never cached. The tab and page are in the URL, so they are plain links; only "Mark as read" runs in the browser. |
```

What this example covers, against the definition of done:

| Rule | Where |
| --- | --- |
| Works for every role that can open it; refuses guests | `requireUser()` + proxy; the backend checks ownership |
| Loading, empty and error states | `loading.tsx`, the two `EmptyState`s, `ErrorState` + `error.tsx` |
| Backend errors shown, never hidden | `errorMessage(error)` in the page; `toast.error` in the button |
| Phone-sized | cards stack (`flex-col sm:flex-row`); `Pagination` collapses |
| Rendering matches the plan, with a row | SSR via `serverFetch`; `rendering.md` row |
| Tests | unit test for `notificationHref`; two Playwright tests |

## 18. PR checklist

Copy this into your PR description and tick it.

```md
- [ ] Branch `feature/<REQ-ID>-<description>` from the latest `develop`; develop pulled in today
- [ ] Only my route folders, `components/<my-module>/` and my tests changed (no shared file, no new package)
- [ ] Every page: loading, empty and error states (GEN-04, GEN-16)
- [ ] Every delete/cancel/suspend asks first with ConfirmButton/ConfirmDialog (GEN-03)
- [ ] Forms use useApiForm; backend field errors appear next to the fields (GEN-02)
- [ ] Data through serverFetch / publicFetch / apiClient only; no token, no BACKEND_URL, no `_id`
- [ ] Private pages call requireUser / requireRole / requireModerator
- [ ] Public pages have title + description metadata
- [ ] Checked at phone width (375 px)
- [ ] Rendering strategy matches the work plan; my row(s) added to docs/frontend/rendering.md
- [ ] 1-3 Playwright tests for my main workflow in e2e/; unit tests for my pure logic in tests/unit/
- [ ] In frontend/: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` all pass
- [ ] traceability.md rows, docs/explanations/<module>.md and docs/ai-logs/<me>.txt updated
- [ ] New assumptions only from my own A-number block; duplicate check prints nothing
- [ ] Conventional Commit messages with requirement IDs; PR description lists the IDs
```
