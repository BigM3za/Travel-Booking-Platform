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

## Blog, community and moderation (Member 8)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/blog` | SSR | The keyword and tag search lives in the URL (`?q=&tag=&page=`), so every result page is server-rendered, shareable and indexable, and always shows the latest posts. It is public data, read with `publicFetch` (no cookies). The search form is a plain GET form that works without JavaScript. |
| `/blog/tags/[tag]` | SSR | The posts of a tag change whenever someone publishes; the page number lives in the URL. Public data, no cookies. |
| `/blog/[id]` | ISR (60 s) + client | A published post is the same for every reader, so it is rendered on its first visit, cached and refreshed at most every 60 seconds, which makes it fast and good for SEO (title, description, Open Graph). It is read without cookies, so no private view is ever cached. Edits, unpublishing and admin hiding refresh it at once with `revalidatePath` (A-808). Likes, comments and the report button are client parts that reload the viewer's own state (`likedByMe`, their hidden comments) with their cookies. Drafts and hidden posts are 404 here (A-807). |
| `/authors/[id]` | ISR (60 s) + client | The author page (name, join date, posts, public itineraries) is the same for everyone and changes rarely, so it is cached like the post page and refreshed when the author changes a post. An ISR page can't read `?page=`, so page 1 is in the cached HTML and "Show more posts" loads further pages in the browser. |
| `/blog/new` | SSR + client | The server checks the traveller's login before sending the form (guests go to `/login?returnTo=`). The editor (validation, tags preview, photo picking, draft or publish) needs client state. |
| `/blog/[id]/edit` | SSR + client | The server reads the post with the author's cookies on every request (never cached), so drafts and hidden posts reach their author, and it refuses other users. The editor, photo manager and delete dialog are client islands. |
| `/blog/mine` | SSR | The author's posts, drafts included, are private and change with every save; they are read with the user's cookies on each request. The tab and page live in the URL. |
| `/admin/reports` | SSR + client actions | The report queue is private and changes with every report and decision, so it is read with the admin's cookies on each request; tab, type and page are in the URL. Dismiss, hide, unhide and delete are confirmed client actions that refresh the server view. |

## Checkout, payments and hotel bookings (Member 6)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/checkout/[type]/[id]` | SSR + client | The booking, its latest payment attempt and its policy snapshot are private and change with every payment, decline and expiry, so the server reads them with the user's cookies on every request (never cached). That lets a reload land on the right step (pay, retry after a decline, processing, paid or expired) and answer "not found" for another user's booking. The policy checkbox, the hold countdown and the Stripe card form (Stripe.js from js.stripe.com) are a client island. |
| `/checkout/[type]/[id]/result` | SSR (+ client refresh while waiting) | The outcome must be exactly what the backend says, so the booking is read server-side on every request. Until Stripe's signed webhook confirms the booking, a small client component re-renders the server page every 2 seconds (A-601); it never decides the result itself. |
