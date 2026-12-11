# Frontend rendering decisions

## Foundation, home and notifications (Member 1)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/` | Static + client | The home page is the same for everyone, so it is prerendered at build time and served from the CDN cache: fast and indexable, with title and description metadata. The flight and hotel search forms are client islands (pickers, date checks against today in the browser) that open `/flights` and `/hotels` with the search in the URL. |
| `/notifications` | SSR | Private, changes whenever a booking, refund, flight change or account event happens, so it is read with the user's cookies on every request and never cached. The tab and page are in the URL (`?filter=unread&page=`), so they are plain links; only "Mark as read" runs in the browser. |
| Shared header | Client | The existing auth provider supplies the current account, signs out and handles session-expiry events during navigation. |
| Notifications bell (header) | Client | Part of the shared header, which is a client component so the root layout never reads cookies and every page keeps its own strategy. It reads the unread count from `GET /api/notifications` in the browser on each page change, on tab focus and after "Mark as read". |
| `not-found`, `error`, `global-error`, `loading` | Static + client | The global 404 and loading pages have no data, so they are static. The error boundaries must be client components (Next.js runs them in the browser to offer "Try again"). Each member's route can add its own `loading.tsx` and `error.tsx`. |
| `/forbidden` | Static + client | The same message for everyone a role check refuses, so it is prerendered; the link back to the user's own home is a small client part. |
| `/ui` | Static (development only) | The shared component showcase for members. It calls `notFound()` in a production build, so graders and users never see it. |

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

## Flight bookings (Member 4)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/flights/[id]/book` | SSR + client | The server reads the traveller's session and, with `?bookingId=`, their private booking on every request (never cached), so it can choose the step (hold, passengers, summary, or a closed state) before the first paint and resume correctly after a refresh. The hold form, passenger form, countdown and inline passenger editing need client state. |
| `/bookings/flights` | SSR | The traveller's own bookings are private and change with every hold, payment, cancellation and expiry, so they are read with the user's cookies on each request and never cached. The tab and page live in the URL (`?group=&page=`), so the list is shareable and the tabs and pagination are plain links with no client JS. |
| `/bookings/flights/[id]` | SSR + client | The booking, its payment and its refund are private and change with payment, cancellation and refund processing, so the server reads them with the user's cookies on every request (never cached) and answers "not found" for a malformed id or another user's booking. The e-ticket download (session refresh first) and the cancellation dialog (refund preview, then confirmation) are client islands. |
| `/airline/flights/[id]/bookings` | SSR + client | Passenger data is private to the flight's own airline and changes with every payment, cancellation and completion, so the server reads it with the moderator's cookies on every request (never cached). The sort and page live in the URL (`?sort=&page=`) as plain links. The work plan says SSR; the one client island is the CSV link, which refreshes the session before the download because the access cookie lasts 15 minutes and `/api` requests do not pass through `proxy.ts`. |

## Hotel search, hotel pages and reviews (Member 5)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/hotels` | SSR | The whole search lives in the URL (A-66 names plus price, rating, sort and page), so every search is a server render of a shareable link. Free rooms change with every booking, so results are never cached; the data is public, so it is read without the visitor's cookies. Only the search card runs in the browser. |
| `/hotels/[id]` | SSR + client | The free rooms for the stay in the URL change with every booking, so the hotel is read on every request. It is read with the visitor's cookies, because a deactivated hotel (admins and its moderator) and a hidden review (its author) depend on who asks. The stay form, the room picker and the Report button run in the browser. |
| Review section on `/bookings/hotels/[id]` | SSR + client | `<BookingReview>` reads the traveller's own review of the reservation with their cookies on every request; writing, editing and deleting it run in the browser, then refresh the page. |
| `/hotel` | SSR | The moderator's home. The hotel (profile, policies, rooms) is private and read with the moderator's cookies on every request. It is the ONE hotel assigned to the account, never taken from the URL. |
| `/hotel/profile` | SSR + client | The saved profile and photos are read on every request (never cached). The form and the photo upload/delete run in the browser, then refresh the page. |
| `/hotel/policies` | SSR + client | The saved check-in/out times and cancellation tiers are read on every request. The tier editor runs in the browser, replaces the policies through the API and refreshes the page. |
| `/hotel/rooms` | SSR + client | The rooms (inactive ones too) are read on every request. The add-room form runs in the browser and opens the new room's page. |
| `/hotel/rooms/[id]` | SSR + client | The room, its date ranges and its night-by-night status change with every booking and block, so they are read on every request; the dates shown live in the URL. Editing, ranges, blocks, deactivation and deletion run in the browser and refresh the page. |
| `/hotel/availability` | SSR | Reservations change all the time, so the room status view is read with the moderator's cookies on every request. The dates and room are in the URL (`?from=&to=&roomId=`), so the view can be reloaded or shared; only the date form runs in the browser. |
| `/admin/hotels` | SSR | Admin data that changes whenever a hotel is created, edited by its moderator or switched off, so it is read with the admin's cookies on every request (never cached); deactivated hotels are only returned to admins. The status tab, filters, sort and page live in the URL, so lists can be reloaded and shared. Only the filter form, the New hotel form and the Deactivate/Reactivate dialog run in the browser. |

## Checkout, payments and hotel bookings (Member 6)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/checkout/[type]/[id]` | SSR + client | The booking, its latest payment attempt and its policy snapshot are private and change with every payment, decline and expiry, so the server reads them with the user's cookies on every request (never cached). That lets a reload land on the right step (pay, retry after a decline, processing, paid or expired) and answer "not found" for another user's booking. The policy checkbox, the hold countdown and the Stripe card form (Stripe.js from js.stripe.com) are a client island. |
| `/checkout/[type]/[id]/result` | SSR (+ client refresh while waiting) | The outcome must be exactly what the backend says, so the booking is read server-side on every request. Until Stripe's signed webhook confirms the booking, a small client component re-renders the server page every 2 seconds (A-601); it never decides the result itself. |
| `/hotels/[id]/book` | SSR + client | Which of the picked rooms are still free changes with every booking, so the server reads the hotel and the rooms free for the stay on every request with the traveller's cookies, and only offers rooms that can still be held. The guests-per-room form (field checks mirroring the backend) and the hold request run in the browser. |
| `/bookings/hotels` | SSR | The traveller's reservations are private and change with every hold, payment, cancellation and expiry, so they are read with the user's cookies on each request and never cached. The tab and page live in the URL (`?group=&page=`), so the list is shareable and the tabs and pagination are plain links with no client JS. |
| `/bookings/hotels/[id]` | SSR + client | The reservation, its payment and its refund are private and change with payment, cancellation and refund processing, so the server reads them with the user's cookies on every request (never cached) and answers "not found" for another user's reservation. The cancel dialog (refund preview, then confirmation) is a client island. Member 5's review section (`<BookingReview>`, its own row above) is rendered in the same request with the same cookies. |
| `/hotel/reservations` | SSR | The hotel's reservations are private to its moderator and change with every hold, payment and cancellation, so they are read with the moderator's cookies on each request and never cached. The hotel comes from the moderator's account, not the URL; the page number lives in the URL so pagination is plain links. |

## Itineraries and budgets (Member 7)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/itineraries` | SSR | Itineraries are private and owner-specific, and the list changes after every create, edit or delete. The server checks the traveller role and uses `serverFetch` on every request. Page and sort live in the URL. |
| `/itineraries/new` | SSR + client | The server checks the traveller role; the client validates the title, country list and first date, then creates a private itinerary through `apiClient`. |
| `/itineraries/[id]` | SSR | The itinerary and its day, activity and city-group data are private and backend-derived. `serverFetch` reads the current owner's version on every request; a missing or non-owned itinerary becomes not-found. |
| `/itineraries/[id]/edit` | SSR + client | The server authorizes and loads the private itinerary, budget summary, and URL-selected hotel/flight results on each request. Shared search components render results from the owner-only endpoints. Client islands submit trip, day, activity, image, budget and transport changes; day order and dates remain backend-derived. |
| `/explore` | SSR | Search filters and pagination live in the URL, and public search results are requested without cookies on every request so travellers can share a current, filterable search. |
| `/explore/[id]` | ISR (60 s) + client | A public itinerary is the same for every visitor, so it is rendered on its first visit, cached and refreshed at most every 60 seconds, which makes it fast and good for SEO (the work plan's strategy; changed from uncached SSR by the Team Leader, A-701). It is read with `publicFetch` without cookies, so no private view is ever cached. Changes that must show at once drop the cached copy with `revalidatePath`: the owner making it private, editing or deleting it (`revalidateItineraryPages`), an admin hiding, unhiding or deleting it (`revalidateBlogPages`), and the owner deactivating their account (`revalidatePagesThatAreGone`, A-69). Private, hidden and deleted itineraries are 404. Clone and report are authenticated client components. |

## Flight search and airline dashboard (Member 3)

| Route | Rendering | Reason |
| --- | --- | --- |
| `/flights` | SSR | The whole search lives in the URL (from, to, date, passengers, cabin, price, sort, page and, for a round trip, the chosen outbound flight), so every search is a server render of a shareable link. Seats left change with every hold and booking, so results are never cached; the data is public, so it is read without the visitor's cookies. Only the search form runs in the browser. |
| `/flights/[id]` | SSR | The seats left per cabin change with every booking, so the flight is read on every request and never cached. The data is public, so it is read without the visitor's cookies. Cancelled and Departed flights are shown as not bookable. |
| `/airline` | SSR | The moderator's home. The airline and its number of scheduled flights are private to the moderator and change with every edit, so they are read with the moderator's cookies on every request. The airline comes from the account (`requireModerator`), never from the URL. |
| `/airline/profile` | SSR + client | The server reads the current airline on every request. The name and code form and the logo upload run in the browser, then refresh the server view. |
| `/airline/policies` | SSR + client | The saved baggage and cancellation policies are read on every request. The two editors run in the browser, replace the whole policy through the API and refresh the page. |
| `/airline/flights` | SSR | The flights, their status and seats left change with every booking, edit and cancellation, so they are read with the moderator's cookies on each request and never cached. The status tab, the flight-number search and the page live in the URL as plain links and a GET form, so the list is shareable and needs no client JS. |
| `/airline/flights/new` | SSR + client | The server checks the role and reads the airline (to warn when it is inactive). The form, with airports chosen from Member 1's picker and local times typed in each airport's zone, runs in the browser and opens the new flight's page. |
| `/airline/flights/[id]` | SSR + client | The flight, its cabins and its seats change with every booking, so the server reads it on every request. A flight of another airline or a malformed id shows "not found". The schedule form, the cabin forms and the cancel dialog run in the browser, send only the changed fields and refresh the page; flights that are not Scheduled show no forms. |
| `/admin/airlines` | SSR + client actions | The list changes whenever an airline is created, activated or deactivated, so it is read with the admin's cookies on every request. The active/inactive tab, the search and the page live in the URL. The create form and the confirmed deactivate or reactivate run in the browser. |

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
