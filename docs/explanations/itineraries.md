# Itineraries & Budgets (Member 7)

**Owner: Member 7 (Eyad)**
**Module:** `backend/src/itineraries/`
**Requirements:** ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-10, ITN-12, ITN-14, ITN-16, ITN-18, ITN-20, ITN-21, GEN-08, GEN-09, GEN-10
**Assumptions:** A-28, A-29, A-30, A-31, A-44, A-47, A-50

---

## 1. How the Module Works (in Plain English)

The Itineraries module allows registered travelers to plan trips day by day, organize activities and budgets in multiple currencies, manage transportation between cities, view consolidated budget summaries converted into their preferred currency, and share or clone public travel plans.

### Key Workflows:
1. **Planning Itineraries and Days:**
   - A user creates an itinerary with a title, travel countries (validated against reference data), a start date, and visibility (private by default).
   - The user adds days (up to 60 days). Each day must specify a city from the predefined city dataset and optional notes.
   - Days can be reordered at any time. When a day is moved, inserted, or deleted, the day numbering, calendar dates, and city groups are recalculated dynamically on read.
2. **Activities & Media:**
   - Users can add activities to any day, with optional 24-hour time (`HH:mm`) and cost (`amount` and `currency`).
   - Up to 5 JPEG or PNG images (under 5 MB) can be attached per activity, validated by magic bytes and stored via the shared `UploadsService` (GEN-08).
3. **Daily Budgets & Intercity Transport:**
   - Daily budgets are categorized into `FOOD`, `ACCOMMODATION`, `IN_CITY_TRANSPORT`, and `ACTIVITIES`, with amounts and currencies.
   - Intercity transport entries record travel modes (Flight, Train, Bus, etc.), origin/destination cities, cost, and the specific day the travel occurs on.
4. **Budget Summary & Currency Conversion:**
   - Summarizes total costs broken down by category, by day, and by city group.
   - Activity costs are aggregated under `ACTIVITIES`.
   - Intercity transport costs are tracked under `INTERCITY_TRANSPORT`.
   - Amounts in different currencies are converted into the user's preferred currency (or a requested currency) using `ExchangeRatesService` with daily caching and stale fallback (ITN-18, A-28).
5. **Public Search & Cloning:**
   - Travelers can make itineraries public (`Visibility.PUBLIC`).
   - Guests and users can search public itineraries by title/destination keyword, country, city, and duration range. Deactivated users' itineraries are excluded (A-50).
   - Any registered traveler can clone a public itinerary. The clone is an independent private copy that deep-copies all days, activities, budgets, and transport costs with new IDs while preserving attribution to the original author (`clonedFrom`).

---

## 2. Key Design Decisions and Why They Were Made

### Single-Document Embedded Schema
- **Decision:** The itinerary, its days, activities, budgets, and transport costs are stored inside a single MongoDB document in the `itineraries` collection.
- **Why:** An itinerary is bounded (maximum 60 days, at most 5 images per activity). Storing everything in one document means:
  - All operations (create, update, day reordering, deletion, cloning) are single-document writes, which are naturally atomic in MongoDB without requiring multi-document replica set transactions.
  - Ownership checks happen once on the root document.
  - No orphaned days, activities, or budgets can exist.

### Day Numbers, Dates, and City Groups are Derived on Read (A-44)
- **Decision:** `dayNumber`, `date`, and `cityGroups` are never stored in the database.
- **Why:** If day numbers or dates were persisted, inserting, deleting, or reordering days would require updating dozens of embedded records, introducing race conditions and potential data inconsistency. By deriving day $N$ as `days[N - 1]`, its date as `startDate + (N - 1)` days, and city groups as runs of consecutive days with the same `cityId`, numbering and dates can never be stale or corrupted.

### Top-Level Addressing via Multikey Indexes
- **Decision:** Top-level endpoints exist for `/api/activities/:id`, `/api/budgets/:id`, and `/api/transport-costs/:id`.
- **Why:** Multikey indexes on `'days.activities._id'`, `'days.budgets._id'`, and `'transportCosts._id'` allow MongoDB to locate the parent itinerary directly. The service verifies `{ 'days.activities._id': id, ownerId: user.id }`, guaranteeing strict ownership enforcement.

### Clones are Completely Independent Copies (A-31)
- **Decision:** When cloning, all days, activities, budgets, and transport costs are given fresh `Types.ObjectId`s. The `clonedFrom` field permanently records the original author's ID, author name, and title.
- **Why:** If the original itinerary is edited or deleted, the clone remains unaffected and valid. Image files on disk are referenced, so deleting an image in the clone only removes the clone's reference without deleting the original author's file.

### Currency Conversion Architecture (ITN-18, A-28)
- **Decision:** All budget items are converted in a single batched call to `ExchangeRatesService.convertMany()`.
- **Why:** This makes only one lookup against the cached rates in MongoDB. If the external FXRatesAPI is down, the system transparently uses the newest cached rates and flags them as `stale: true` along with the `rateDate`.

---

## 3. Milestone 2 frontend (Member 7 scope)

The private traveller UI covers `/itineraries` (the paginated list), `/itineraries/new` (private-by-default creation), `/itineraries/[id]` (read-only private overview), and `/itineraries/[id]/edit` (the editor). Private reads use `serverFetch`; browser writes use `apiClient`. No access token is read by client code. Destructive actions ask for confirmation, forms show backend validation errors, and the budget summary displays the selected currency, rate date and stale-rate notice when the backend reports cached rates. City IDs shown in lists, day headings, city-group summaries and transport-day selectors are resolved by paging the public city reference endpoint until the itinerary's city IDs are found; the fetched reference pages are cached for one hour.

The editor can create and update itinerary details, add/edit/reorder/delete days, create/edit/delete activities and daily budgets, upload/remove activity images, and create/edit/delete intercity transport. Clearing an activity's optional time sends explicit `null` in the PATCH body; omitting the field would preserve the old value. Itinerary, day and activity dates and city groups are taken from API responses rather than stored in browser state. Hotel search embeds Member 5's `HotelSearchForm` and `HotelResults` against the owner-only `GET /api/itineraries/:id/hotels` route for the selected city group.

Flight search uses Member 3's `FlightSearchForm` in filters mode and `FlightResults`. A small route form supplies the origin, trip type and dates; outbound defaults to the itinerary start date and round-trip return to the last day. The owner-only itinerary endpoint searches all eligible airports in the first day's city (ITN-26) and returns a result group per airport. When the traveller selects an outbound flight, the server verifies that flight and shows return flights for its arrival airport. Booking proceeds through the shared flight flow.

Public itinerary discovery is implemented at `/explore` (SSR, URL-backed keyword/country/city/duration filters and pagination). `/explore/[id]` is ISR (60 s, the work plan's strategy; changed from uncached SSR by the Team Leader, A-701). Every change that must show at once drops the cached copy with `revalidatePath`: the owner making it private, editing or deleting it in the editor, an admin hiding, unhiding or deleting it, and the owner deactivating their account (A-69). It renders author credit, backend-derived days, activities, images, daily budgets and transport costs, and embeds Member 8's report button. Travellers can clone the source into an independent private itinerary and are taken to their copy. The authenticated owner server action also invalidates the author's ISR page after a public edit or deletion. If that refresh fails after the backend has accepted the write, the editor warns about the listing without calling the save or delete a failure.

### Frontend design decisions

- **Server-render private data.** The list, overview and edit page load with the session cookies forwarded by `serverFetch`; private itinerary data is not cached or exposed to guests.
- **Use API responses as the source of truth.** After a write, the editor replaces itinerary state with the backend's response. The backend alone derives sequential day numbers, dates and city groups.
- **Keep search state in the URL.** The chosen hotel city group and search filters survive reloads and browser navigation. Hotel dates follow that group's first and last itinerary day. The editor refreshes the server-rendered search panels when trip dates or the order of cities changes, so adding the first day enables flight search without a reload.
- **Keep backend constraints visible.** The editor surfaces form errors, confirms deletions, limits currency choices through the shared picker, and presents the budget rate date and stale-rate flag from the backend.

---

## 4. Likely TA Questions & Answers

### Q1: "How do you prevent day numbers and dates from getting out of sync when a user deletes or reorders a day?"
**Answer:** We never store day numbers or calendar dates in the database (Assumption A-44). The itinerary stores an ordered array of days and a `startDate`. Day $N$ is always index $N-1$, and its date is dynamically calculated as `startDate + (N - 1) days`. When a day is reordered via `PATCH /days/reorder` or deleted via `DELETE /days/:dayId`, the array elements are shifted, and the read-side mapper (`toItineraryView`) instantly derives the correct numbering, dates, and city groups without any risk of desynchronization.

### Q2: "What happens to transport costs and activities when an itinerary day is deleted?"
**Answer:** Activities and daily budget entries are embedded directly in the `ItineraryDay` subdocument, so deleting the day removes them automatically. Transport costs reference the day via `dayId`. When `removeDay()` is called, we filter out any transport costs where `cost.dayId === dayId` (Assumption A-47). In addition, uploaded image files are cleaned up only if no other cloned itinerary references them (reference counting via `countDocuments`), ensuring clones never end up with broken image URLs.

### Q3: "How do you enforce access control so only travellers can use itinerary routes, and Bob cannot modify or view Alice's private itinerary?"
**Answer:** The private itinerary, activity, budget and transport-cost routes declare `@Roles(Role.USER)`. The global authentication guard returns 401 for guests, and the role guard returns 403 for admins and moderators before DTO validation. Each handler passes the authenticated user to the service, where `findOwned(itineraryId, user)` executes:
`this.itineraryModel.findOne({ _id: itineraryId, ownerId: user.id })`.
If the itinerary does not exist or belongs to another user, we return HTTP 404 `ITINERARY_NOT_FOUND` (in accordance with ACC-11, preventing information disclosure about whether another user's resource exists).

### Q4: "How does currency conversion work in the budget summary if FXRatesAPI is down?"
**Answer:** As specified in ITN-18 and Assumption A-28, exchange rates are fetched at most once per day and cached in the `exchange_rates` collection. If the external FXRatesAPI fails, `ExchangeRatesService` falls back to the most recent cached rates, returning the rate date and setting `stale: true`. An error (503) is only returned if the external API is unreachable and no rates have ever been cached.

### Q5: "If Alice deletes her public itinerary, what happens to Bob's clone of it?"
**Answer:** Bob's clone is completely unaffected (ITN-01, ITN-21, A-31). When Bob clones the itinerary, we perform a deep copy with new MongoDB ObjectIds for all days, activities, budgets, and transport costs. The original author's name and ID are captured in `clonedFrom: { itineraryId, authorId, authorName, title }` at the moment of cloning, preserving attribution permanently even if Alice deletes her account or itinerary. Furthermore, image files on disk are reference-counted: deleting the original itinerary only unlinks an image if no clone references its URL, so Bob's cloned images never break with 404s.

### Q6: "Why are some endpoints under `/api/itineraries` while others are under `/api/activities`, `/api/budgets`, and `/api/transport-costs`?"
**Answer:** This strictly follows the endpoint contract specified in PDF §8.8 and `team-work-plan.pdf`. Creating a day, activity, or budget requires the parent context (`POST /api/itineraries/:id/days/:dayId/activities`), but modifying or deleting individual items uses top-level REST resource identifiers (`PATCH /api/activities/:id`). We resolve the parent itinerary using multikey indexes on the embedded `_id` fields.

### Q7: "How is content moderation handled for itineraries?"
**Answer:** `ItineraryModeration` registers with `ModerationRegistry` from the itineraries module. A user can report an itinerary only if it is public and visible to them, and the shared report index prevents a duplicate report by that user. Admin hide/unhide uses a conditional update, so only a real state change produces an audit entry. Hidden itineraries disappear from public search and detail but remain visible to their owner and admins. Admin deletion removes the itinerary and cleans up activity images no longer referenced by a clone; other users' clones remain independent.

### Q8: "How does the itinerary moderation handler avoid changing another module's data?"
**Answer:** The handler implements `ModeratableContentService` inside `backend/src/itineraries/`. It reads and changes only itinerary documents, delegates hidden-state changes and deletion cleanup to `ItinerariesService`, and lets the moderation module close reports and write the shared audit entry.

### Q9: "Why is `ownerId` declared with `SchemaTypes.ObjectId`?"
**Answer:** `type: Types.ObjectId` compiles to `Mixed` in our Mongoose version, so the API used to store the owner id as a string. Our own queries matched, but Member 5's ITN-25 and Member 3's ITN-26 query by ObjectId and returned 404 to the owner. `SchemaTypes.ObjectId` makes Mongoose cast both writes and queries (A-61, regression test `itinerary-api-ids.e2e-spec.ts`).

### Q10: "How can `/explore/[id]` be ISR if a private itinerary must disappear immediately?"
**Answer:** The page is cached for up to 60 seconds, but every change that must show at once drops the cached copy: the editor calls `revalidateItineraryPages` after the owner makes the trip private, edits or deletes it; the admin's report screen calls `revalidateBlogPages` after hiding, unhiding or deleting it; and the account page calls `revalidatePagesThatAreGone` after the owner deactivates their account. The next request renders again, the backend answers 404, and the visitor sees "Page not found". Only a change made outside the frontend (for example straight through Swagger) can show the old page for up to 60 seconds. Until 2026-12-11 the page was uncached SSR (A-700); the Team Leader switched it to the work plan's ISR for the final evaluation (A-701). `public-pages-cache.spec.ts` checks the cache and each refresh.
