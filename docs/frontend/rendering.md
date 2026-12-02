# Frontend rendering decisions

## Accounts and administration

| Route | Rendering | Reason |
| --- | --- | --- |
| `/register` | Static + client | Everyone sees the same registration form. The browser checks input and consent, submits to the API and displays field errors. |
| `/login` | Static + client | The public shell and metadata can be prerendered. The form reads the return URL and chooses a destination from the authenticated account. |
| `/account` | SSR + client | The server reads the current account on each request. Profile edits and the deactivation dialog need client state. |
| `/account/password` | SSR + client | The server checks the session and temporary-password flag. The client submits the password change and sends the user to sign in again. |
| `/admin` | SSR | The server checks the administrator role before showing management links. |
| `/admin/accounts` | SSR + client actions | The query string selects a filtered page of private accounts. Confirmation and password reset run in the browser. |
| `/admin/moderators/new` | SSR + client | The server authorizes the admin and loads provider choices. The form validates one assignment and submits the matching role. |
| `/admin/providers` | SSR + client actions | Provider status and pagination must reflect current data. A confirmed change refreshes the server view. |
| `/admin/bookings` | SSR | Type, status and travel-date filters select a private, read-only result page on each request. |
| `/admin/audit-logs` | SSR | The private audit trail changes as admins and moderators act. Filters and pagination are shareable in the URL. |
| Shared header | Client | The existing auth provider supplies the current account, signs out and handles session-expiry events during navigation. |

## Flight bookings (Member 4)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/flights/[id]/book` | SSR + client | The server reads the traveller's session and, with `?bookingId=`, their private booking on every request (never cached), so it can choose the step (hold, passengers, summary, or a closed state) before the first paint and resume correctly after a refresh. The hold form, passenger form, countdown and inline passenger editing need client state. |
| `/bookings/flights` | SSR | The traveller's own bookings are private and change with every hold, payment, cancellation and expiry, so they are read with the user's cookies on each request and never cached. The tab and page live in the URL (`?group=&page=`), so the list is shareable and the tabs and pagination are plain links with no client JS. |
| `/bookings/flights/[id]` | SSR + client | The booking, its payment and its refund are private and change with payment, cancellation and refund processing, so the server reads them with the user's cookies on every request (never cached) and answers "not found" for a malformed id or another user's booking. The e-ticket download (session refresh first) and the cancellation dialog (refund preview, then confirmation) are client islands. |

## Checkout, payments and hotel bookings (Member 6)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/checkout/[type]/[id]` | SSR + client | The booking, its latest payment attempt and its policy snapshot are private and change with every payment, decline and expiry, so the server reads them with the user's cookies on every request (never cached). That lets a reload land on the right step (pay, retry after a decline, processing, paid or expired) and answer "not found" for another user's booking. The policy checkbox, the hold countdown and the Stripe card form (Stripe.js from js.stripe.com) are a client island. |
| `/checkout/[type]/[id]/result` | SSR (+ client refresh while waiting) | The outcome must be exactly what the backend says, so the booking is read server-side on every request. Until Stripe's signed webhook confirms the booking, a small client component re-renders the server page every 2 seconds (A-601); it never decides the result itself. |

## Itineraries and budgets (Member 7)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/itineraries` | SSR | Itineraries are private and owner-specific, and the list changes after every create, edit or delete. The server checks the traveller role and uses `serverFetch` on every request. Page and sort live in the URL. |
| `/itineraries/new` | SSR + client | The server checks the traveller role; the client validates the title, country list and first date, then creates a private itinerary through `apiClient`. |
| `/itineraries/[id]` | SSR | The itinerary and its day, activity and city-group data are private and backend-derived. `serverFetch` reads the current owner's version on every request; a missing or non-owned itinerary becomes not-found. |
| `/itineraries/[id]/edit` | SSR + client | The server authorizes and loads the private itinerary, budget summary, and URL-selected hotel/flight results on each request. Client islands submit trip, day, activity, image, budget and transport changes; day order and dates remain backend-derived. |
