# Hotels module (Member 5: Eyad Alsayed)

Code: `backend/src/hotels/`. Tests: `backend/test/e2e/hotels-*.e2e-spec.ts`.

| PR | Requirements | Status |
|---|---|---|
| 1. Hotel profile | HTL-01, HTL-02 (profile part), HTL-03, HTL-05 (room fields), HTL-09, HTL-10 | Done |
| 2. Rooms availability | HTL-04, HTL-05 (availability), HTL-06, HTL-08 | Done |
| 3. Hotel search | HTL-11, HTL-12, HTL-15, HTL-02 (available rooms), ITN-25 | Done |
| 4. Reviews | HTL-23, HTL-24, review moderation (GEN-10) | Done |
| 5. Search and hotel pages (Milestone 2 frontend) | HTL-11, HTL-12 (`/hotels`), HTL-02, HTL-15, HTL-24 (`/hotels/[id]`), ITN-25 (embeddable search for Member 7) | Done |
| 6. Review form (Milestone 2) | HTL-23, HTL-24, GEN-09 | Done |
| 7. Hotel moderator dashboard (Milestone 2) | HTL-01, HTL-03 to HTL-06, HTL-08 to HTL-10 (`/hotel` pages) | In review |
| 8. Admin hotels and browser tests (Milestone 2) | HTL-01, ACC-15 (`/admin/hotels`); Playwright tests of the admin and moderator workflows | In review |

## How it works
- **Hotels** (`hotels.controller.ts`, `hotels.service.ts`):
  - An admin creates a hotel: name, address, city and country, description, star class 1-5 and amenities.
  - The city and country must exist in the seeded reference data, and the city must be in that country.
  - From then on, only the hotel moderator assigned to that hotel can change it: the profile, up to 5 photos, and the policies.
- **Policies** (`PUT /api/hotels/:id/policies`):
  - Standard check-in and check-out times as `HH:mm` (hotel local time).
  - A list of refund tiers: "cancel at least N days before check-in and get P% back". Each N is used once.
  - The policy is embedded in the hotel. Member 6 copies it onto each reservation when it is held, so changing it later never changes an existing booking.
- **Rooms** (`rooms.controller.ts`, `rooms.service.ts`):
  - Each room is its own document in `rooms`, with a name unique within its hotel, type, beds, max occupancy (≥ 1) and price per night (> 0).
  - A new room can't be booked until it has availability dates (A-24).
- **Availability** (`room-availability.service.ts`):
  - **Bookable ranges (HTL-04)** are stored on the room as half-open ranges `[startDate, endDate)`: `startDate` is the first bookable night and `endDate` is the day after the last one, like check-in and check-out. They must not overlap. Ranges that touch are merged into one (A-502).
  - **Editing or removing a range (HTL-05)** is refused if a night that stops being bookable has a Confirmed or Pending Payment reservation.
  - **Blocking (HTL-06)** writes one `BLOCKED` document per night into `room_nights`, the same collection Member 6 uses for held and booked nights. Unblocking deletes them by their `blockId`.
  - **The status view (HTL-08)** shows each night of each room as AVAILABLE, BOOKED (with the reservation reference, or the id of an unpaid hold) or BLOCKED (a moderator block, or `NOT_OPEN` outside every range) (A-48).
- **Deactivating and deleting rooms** (`rooms.service.ts`, HTL-06):
  - Deactivating is refused while the room has an upcoming Confirmed or Pending Payment night. The save only goes through if the room's version (`__v`) is unchanged since that check; otherwise it checks again, so a hold that lands in between is caught (Q15).
  - Deleting is allowed only if the room was never part of any reservation (A-25); otherwise the moderator deactivates it.
- **The shared availability function** (`availability.service.ts`, contract §2): `findFreeRooms(hotelId, checkIn, checkOut)`.
  - A room is free when the room and hotel are active, one availability range covers every night, and no night is booked, blocked or held by an unexpired hold.
  - Search, available rooms and itinerary hotels all use it. It is exported for Member 6.
- **Search** (`hotel-search.service.ts`, `GET /api/hotels/search`, HTL-11 and HTL-12), public:
  1. Find the active hotels in the city, or in the country's cities.
  2. Leave out cities where check-in is already in the past in that city's time zone (A-02).
  3. Load all their free rooms with one query.
  4. Keep a hotel if its N largest free rooms together fit the guests (A-26).
  5. Its price is the cheapest "qualifying" room (A-504).
  6. Apply the price and rating filters, sort by price or rating, and paginate.
- **Available rooms** (`GET /api/hotels/:id/rooms/available`, HTL-15, and `GET /api/hotels/:id?checkIn&checkOut`, HTL-02): the free rooms, cheapest first, with the total for the stay. The endpoint is paginated in the shared envelope (GEN-05) with the stay fields on top; the hotel page still lists every free room (A-504). These are the `roomId`s the guest sends to Member 6's `POST /api/hotel-bookings`.
- **Hotel list** (`GET /api/hotels`, HTL-01, A-506): every hotel without dates, for the admin screens (pick a hotel for a new moderator, deactivate one) and for browsing. Admins also see deactivated hotels and can filter by `isActive`; everyone else sees active ones only. Filters: `search` (name), `cityId`, `countryCode`; sorted by name by default; paginated with Member 1's `paginate()`.
- **Itinerary hotels** (`GET /api/itineraries/:id/hotels?group=N`, ITN-25):
  - The owner picks a city group of their itinerary. Groups come from Member 7's `buildCityGroups`, so they are exactly the groups the itinerary page shows.
  - Check-in is the group's first day and check-out the day after its last day. The same search then runs for that city.
- **Reviews** (`reviews.service.ts`, `reviews.controller.ts`, HTL-23 and HTL-24):
  - The owner of a Completed reservation posts one rating (1-5) and optional text (≤ 1000 characters) with `POST /api/hotel-bookings/:id/review`. They can edit it (`PATCH /api/reviews/:id`) or delete it (`DELETE /api/reviews/:id`).
  - `GET /api/hotel-bookings/:id/review` returns `{ review }`: the traveller's review of that reservation, or `null` before they write one (A-508). The reservation page uses it to show the form or the review after a reload.
  - Each change recalculates the hotel's `ratingAvg` and `ratingCount` in the same transaction.
  - Every review includes `userId`, the author, so the Report button is hidden on the user's own review (A-508).
  - `GET /api/hotels/:id/reviews` is public. It shows the average, the count and the reviews, newest first and paginated. The hotel page shows the 5 newest.
- **Review moderation** (`review-moderation.ts`, GEN-10): the REVIEW handler for Member 8's report, hide and delete system.
  - Hiding or deleting a review recalculates the rating, because hidden reviews don't count (A-49).
  - Hidden reviews are shown only to their author and admins.
- **Hotel page** (`GET /api/hotels/:id`): public. It shows the profile, photos, amenities, policies, average rating and rooms.
  - A hotel deactivated by an admin (ACC-15) is a 404 for the public. Admins and its moderator still see it (A-500).
- **Who uses this module:**
  - Member 2 calls `HotelsService.setActive()` to deactivate and reactivate hotels.
  - Member 6 reads the Hotel, Room and RoomNight models to hold, pay for and cancel reservations.

## Key design decisions
1. **Access is checked on the server, with the shared guards.**
   - `@Roles(Role.HOTEL_MODERATOR)` checks the role.
   - `@AssignedProvider(ProviderType.HOTEL)` checks that the `:id` in the URL is the moderator's own hotel. Otherwise the answer is 403 `PROVIDER_NOT_ASSIGNED`.
   - Admins create hotels but don't edit them (A-501), like airlines.
2. **Photos are embedded and the 5-photo limit is atomic.** The photo is added with one conditional update: "push only if `images[4]` doesn't exist yet". Two parallel uploads can never make a 6th photo; the test fires 6 uploads at once on a hotel with 3 photos and exactly 2 succeed. A rejected upload deletes its file, so nothing is left on disk.
3. **Rooms are a separate collection.** Rooms are created, edited, deactivated and booked on their own, and reservations point at them by id. Uniqueness of the room name is a database unique index on (hotelId, name), so it also holds under concurrency (409 `ROOM_NAME_TAKEN`).
4. **Price edits don't touch reservations.** A reservation stores the price per night it was made at. The test makes a hold at $100, changes the price to $300, and checks that the booking still says $100 × 2 nights = $200.
5. **No module cycle.** AccountsModule, PaymentsModule and HotelBookingsModule import HotelsModule, so HotelsModule never imports them back. City and Country are registered here with `forFeature` and only read.
6. **One night = one document, and the database guarantees no double claim (A-45).**
   - `room_nights` has a unique index on (roomId, date). A block inserts all its nights in one transaction.
   - If any night is already held, booked or blocked, the insert hits a duplicate key, the whole block rolls back and the answer is 409 `DATES_NOT_FREE`.
   - The same index decides races between a block and a guest's hold: tests send a block and two holds for the same night at once, and exactly one wins.
7. **Range edits use an optimistic version check.** The new list of ranges is saved only if the room's version hasn't changed since it was read; otherwise it is re-checked against the new list. Three parallel overlapping ranges therefore end with exactly one saved. Deactivating a room uses the same version check (Q15).
8. **Expired holds don't count.** A HELD night whose `expiresAt` has passed is free for blocking, removing availability, deactivating and the status view, even before Member 6's expiry job deletes it.
9. **Search is computed, not stored.** Availability changes every time someone books or blocks, so search works it out per request: one query for the hotels, one for their rooms, and one `distinct` on `room_nights` for the taken rooms. Price and rating sorting and pagination then happen in memory, because the price depends on the guests and dates.
10. **One rule for search and booking.** Search uses the same free-room rule as `findFreeRooms`. Because touching ranges are merged (A-502), "one range covers the stay" means the same thing here and in Member 6's hold. A hotel that search shows can therefore be booked.
11. **The rating can't go stale under concurrency.** The average is recalculated from the reviews in the same transaction that changes a review, and that update always increments the hotel's version. Two transactions changing reviews of the same hotel therefore write-conflict, and MongoDB retries the later one, which then sees both reviews. The test sends 6 reviews at once and gets exactly count 6 with the right average. One review per reservation is a unique index, so 5 parallel reviews of one stay give exactly 1 success.
12. **The moderation handler registers itself without a module cycle.** ModerationModule → AccountsModule → HotelsModule already exists, so HotelsModule can't import ModerationModule. The handler gets the registry once at startup with `ModuleRef.get(ModerationRegistry, { strict: false })`. Member 8's two tests that expected reviews to be "not available yet" (501) were changed to expect 404 for a missing review, with Member 8's approval.
13. **Malformed ids are 400, not 500.** Route params are validated with `@IsMongoId()` DTOs.
14. **An action and its audit entry are saved together.** Creating a hotel, deactivating, reactivating or deleting a room, and blocking or unblocking dates each write their audit entry (GEN-07) inside the same transaction as the change. If the audit write fails, the change is rolled back, and a refused request (409 or 404) leaves no entry (Q16).

## Likely TA questions
**Q1. How do you stop a hotel moderator from editing another hotel?**
Every write endpoint has `@Roles(HOTEL_MODERATOR)` and `@AssignedProvider(HOTEL)`. The guard compares the hotel id in the URL with the hotel saved on the moderator's account (`moderatorAssignment.providerId`). If they differ, the answer is 403 `PROVIDER_NOT_ASSIGNED`. Rooms are always looked up with both `_id` and `hotelId`, so a moderator can't reach another hotel's room through their own hotel's URL (404).

**Q2. How is "at most 5 photos" enforced, even with two uploads at the same time?**
The upload is saved with `findOneAndUpdate({ _id, 'images.4': { $exists: false } }, { $push: ... })`. MongoDB applies that update atomically, so it only succeeds while there are fewer than 5 photos. If it fails, the uploaded file is deleted and the answer is 409 `IMAGE_LIMIT_REACHED`. A test fires 6 parallel uploads at a hotel with 3 photos: exactly 2 succeed and the hotel ends with 5.

**Q3. If the moderator changes the room price, what happens to existing bookings?**
Nothing. Each reservation copies the room's price per night (and the hotel's policies) when it is created. Totals and refunds use that copy. The e2e test proves it.

**Q4. How do the cancellation tiers work?**
Each tier is "N days before check-in → P% refund", with N a whole number ≥ 0 used only once and P from 0 to 100. When a guest cancels, the refund uses the tier with the highest N that is still ≤ the days left before check-in; if none applies, the refund is 0% (same rule as FLT-09, A-22). Tiers are stored highest N first. An empty list means no refund.

**Q5. Why validate city and country against the reference data?**
Search filters hotels by city or country, and the hotel's "today" comes from its city's time zone (A-02). A free-text city would break both. So `cityId` must be a seeded city, `countryCode` a seeded country, and the city must be in that country (400 `INVALID_LOCATION`).

**Q6. What happens to a hotel that an admin deactivates?**
Member 2's endpoint calls `HotelsService.setActive(id, false)`. The public hotel page then answers 404 and search leaves the hotel out. Its moderator and admins can still open it, and existing confirmed bookings stay valid.

**Q7. How do you make sure a block never overlaps a reservation, even if a guest books at the same moment?**
Held, booked and blocked nights all live in `room_nights`, one document per room per night, with a unique index on (roomId, date). A block inserts its nights in a transaction. If a guest already holds one of them, the duplicate key error rolls back the whole block (409). If both happen at the same moment, the database lets exactly one of them insert that night. The test fires a block and two holds together and checks that exactly one succeeds and the night has exactly one document.

**Q8. Why can a room with an expired booking not be deleted?**
HTL-06 says delete only rooms that were "never reserved". We read that as any reservation in any state, including expired or cancelled ones (A-25). Bookings keep a reference to the room for their history and receipts, so deleting the room would break them. The moderator deactivates it instead, which hides it from search but keeps the history.

**Q9. How does search decide that a hotel fits 5 guests in 2 rooms?**
It takes the hotel's free rooms for the whole stay and sorts them by max occupancy. It adds up the 2 largest; if that is at least 5, the hotel is listed (A-26). For example, rooms for 4 and 2 fit (6 ≥ 5), but three rooms for 1 never fit 3 guests in 2 rooms. The price shown is the cheapest room that can be part of such a combination, so a single room too small for anyone in the party is not advertised as the price.

**Q10. How do you handle "check-in can't be in the past" with time zones?**
"Today" is taken in the hotel city's IANA time zone, from the seeded reference data (A-02). Searching a city where it is already tomorrow, with today's date somewhere else, gives 400 `CHECK_IN_IN_PAST`. In a country search, only the cities where the date is still valid are searched. A test uses two cities 25 hours apart (Kiritimati and Pago Pago) to prove it.

**Q11. How does the itinerary hotel search reuse hotel search?**
It loads the owner's itinerary (anyone else gets 404) and builds the city groups with Member 7's own function. It takes group N's city and dates: check-in is the first day, check-out the day after the last. It then calls the same private search method as `GET /api/hotels/search`, so filters, sorting and pagination behave the same way.

**Q12. Who can review a hotel, and how do you stop two reviews for one stay?**
Only a traveller whose reservation is Completed (Member 6 marks it after check-out) can review it. Anything else is 409, and someone else's reservation is 404. There is a unique index on `bookingId` in `reviews`, so a second review fails with 409 `REVIEW_ALREADY_EXISTS` even if two requests arrive at the same time (tested with 5 in parallel).

**Q13. How is the average rating kept correct?**
It is never adjusted by adding or subtracting. Every create, edit, delete, hide or unhide recalculates it with an aggregation over the hotel's visible reviews, inside the same transaction, and stores it on the hotel together with the count. Hidden reviews are excluded (A-49). Concurrent changes to one hotel are serialized by a version bump on the hotel document.

**Q14. What happens when an admin hides a review?**
Member 8's endpoint calls my handler. It flips `isHidden` with a conditional update, so of two admins acting at once exactly one "changes" it, and it recalculates the rating in the same transaction. The review disappears from the public list and the average. Its author and admins still see it, marked `isHidden: true`.

**Q15. What if a guest holds a room at the same moment the moderator deactivates it?**
Deactivating first checks that no upcoming night is held or booked, then saves `isActive: false`. A hold could slip in between those two steps, so the save is conditional: it only matches if the room's version (`__v`) is still the one read before the check, and it bumps the version. Member 6's hold bumps the same version inside its transaction. If the hold lands first, my save matches nothing, so I check again, find the hold and answer 409 `ROOM_HAS_RESERVATIONS`. If my save lands first, the hold's conditional write fails because the room is no longer active. A test forces a hold into that gap and expects the 409; a second one changes only the version and expects the deactivation to retry and succeed.

**Q16. Which hotel actions are in the audit log, and what if writing the entry fails?**
Six actions, with the names from A-33: `HOTEL_CREATED` (by the admin, target `HOTEL`, the name in `details`), and, by the hotel moderator, `ROOM_DEACTIVATED`, `ROOM_REACTIVATED`, `ROOM_DELETED`, `ROOM_DATES_BLOCKED` and `ROOM_DATES_UNBLOCKED` (target `ROOM`, with the `hotelId`, and for blocks the `blockId`, dates and number of nights in `details`). Each entry is written with Member 1's `AuditLogService` in the same transaction as the action, like Member 3's flight cancellation. So if the audit write fails, the whole action is rolled back and the API answers 500; nothing changes without a record. Deactivating a room that is already inactive, or reactivating one that is already active, changes nothing, so it writes no entry. A test checks each entry, that refused requests write none, and that a failing audit write rolls the action back.

**Q17. How is `GET /api/hotels` different from hotel search, and who sees deactivated hotels?**
Search (`/api/hotels/search`) needs dates and guests and only lists hotels with free rooms, so it can't serve the admin screens. `GET /api/hotels` lists hotels without dates, filtered by name, city or country, sorted and paginated with the shared helper. Admins see every hotel and can filter by `isActive`, because they deactivate hotels and assign moderators to them. Everyone else only ever gets active hotels (ACC-15), so `isActive=false` gives them an empty list instead of the hidden hotels (A-506).

## Frontend (Milestone 2)
Code: `frontend/app/hotels/`, `frontend/components/hotels/`. Tests: `frontend/tests/unit/hotels-search-params.test.ts`.

### How the pages work
- **`/hotels` (SSR, HTL-11, HTL-12).** The whole search is in the URL, with the backend's own names (A-66): `/hotels?cityId=cairo&checkIn=2030-06-10&checkOut=2030-06-13&guests=2&rooms=1&minRating=4&sort=-rating&page=2`.
  - The server reads the URL (`readHotelSearch`), calls `GET /api/hotels/search` and renders the results. Without a destination (a country, optionally a city) and both dates it shows the form and a prompt instead, without calling the backend: HTL-11 searches "by city or country", and the backend refuses a search with neither.
  - The search card (`HotelSearchForm`) is the only part that runs in the browser. It checks what the backend checks (a country, dates, rooms ≤ guests, min ≤ max price), then opens the new URL. The server renders that URL again.
  - A search the backend refuses (400, e.g. a past check-in) is shown next to the form with the backend's message, and each field error the backend names appears under its field (GEN-02). Anything else (backend down) goes to the error page with "Try again".
  - No results with a price or rating filter offers a link that removes those filters.
- **`/hotels/[id]` (SSR, HTL-02, HTL-15, HTL-24).** Profile, photos, stars, address, amenities, check-in/out times, the cancellation tiers as sentences, the average rating and the reviews, 5 per page, newest first.
  - With `?checkIn=&checkOut=&guests=` in the URL it also lists the rooms free for that stay. The stay form changes the URL, so the server lists the rooms again.
  - The visitor ticks one or more free rooms. The page adds up the total and how many people they sleep, warns if that is less than the guests, and the "Book" link opens Member 6's `/hotels/[id]/book` with the picked rooms (A-507).
  - Without dates it lists the hotel's rooms with their price per night and asks for dates.
  - A stay the backend refuses (a past check-in) still shows the hotel, with the backend's message in the rooms section.
- **Review form (HTL-23), for Member 6's `/bookings/hotels/[id]`.** `<BookingReview bookingId status />` is a server component: on a Completed reservation it reads the traveller's review (`GET /api/hotel-bookings/:id/review`) and renders `ReviewForm` (client).
  - No review yet: five star radio buttons (keyboard and screen-reader friendly) and an optional text with a characters-left counter. The checks mirror the backend (a whole number 1-5; at most 1000 characters after trimming), and backend field errors appear under the fields.
  - A review: its stars, date and text, with **Edit review** (the same form, prefilled) and **Delete review**, which asks first (GEN-03). A review hidden by an admin shows a notice that only the author and admins see it.
  - A Confirmed reservation shows a note that reviews open after check-out; other statuses show nothing. The backend still decides who may review what.
- **Report button on reviews (GEN-09).** Each review on `/hotels/[id]` has Member 8's `<ReportButton targetType="REVIEW">`, which only travellers see, and not on their own review.
- **For Member 7 (ITN-25).** `HotelSearchForm` with `variant="filters"`, `pathname` and `keep` (e.g. `{ group: '2' }`) gives the guests, rooms, price, rating and sort controls without destination and dates. `hotelFilterQuery(readHotelSearch(params))` is the query for `GET /api/itineraries/:id/hotels`, and `HotelResults` renders its answer, with the group's stay passed on to the hotel page.

### Key decisions
1. **SSR for both pages.** Free rooms change with every booking, so the results can't be cached (no Static or ISR). Rendering on the server gives fresh results, a shareable link, pages that work without JavaScript, and real content for search engines.
2. **`publicFetch` for search, `serverFetch` for the hotel page.** Search results are the same for everyone, so they are fetched without the visitor's cookies. The hotel page depends on who asks: a deactivated hotel is visible only to admins and its moderator (A-500), and a hidden review only to its author. It therefore forwards the login cookies.
3. **One request for the hotel per render.** `generateMetadata` (title and description) and the page both need the hotel, so the fetch is wrapped in React `cache()`.
4. **Bad URLs never break the page.** Malformed values (`guests=0`, `page=abc`, `sort=name`) are dropped and the defaults used. An id that isn't a MongoDB id is a 404 without calling the backend. The backend still checks everything that is sent.
5. **City and country names** come from the reference lists, cached for an hour with `publicFetch(..., { revalidate: 3600 })`, because they never change while the app runs. If the lookup fails, the page shows the code.
6. **Plain `<img>` for photos**, like Member 1's upload component: uploaded photos are served as they are through the `/uploads` rewrite. `next/image` would need the backend's host configured.

### Likely TA questions (frontend)
**Q18. Why is the search state in the URL and not in React state?**
The work plan requires it ("results are shareable and server-rendered"). The URL is the state: the server can render exactly that search, Back and Forward work, a link can be shared or bookmarked, and a refresh shows the same results. The form only builds the next URL, and a new search always starts at page 1.

**Q19. Why is `/hotels` SSR and not ISR or Static?**
The answer depends on live availability, which changes with every booking, block and expired hold. A cached page could show a hotel that has no free room anymore. SSR is also needed because every URL (destination, dates, filters, page) is a different result.

**Q20. What if the URL has both `cityId` and `countryCode`, or a city but no country?**
The backend refuses both (400 `ONE_LOCATION_ONLY`), so the page sends only the city, as the home page does (A-66). A home-page link has a city but no country, so the form looks the country up from the city list to show both pickers filled in.

**Q21. How does a visitor book several rooms from the hotel page?**
They tick the rooms they want from the list of rooms free for their dates (HTL-15). The page shows the total and how many people the rooms sleep, and "Book" opens Member 6's booking page with `roomIds=a,b`, the dates and the guests (A-507). That page assigns the guests per room and holds the rooms. The backend checks the rooms are free, active and big enough again, so a changed URL can't book anything wrong.

**Q22. Does the frontend decide who can see a deactivated hotel or a hidden review?**
No. The hotel page forwards the visitor's login cookies, and the backend decides (A-500, review moderation). The page only shows a notice when the backend returns a deactivated hotel (admins and its moderator) or a hidden review (its author). The frontend checks are convenience only.

**Q23. What does the visitor see while a search runs, or when it fails?**
`loading.tsx` shows a skeleton while the server renders. A search the backend refuses shows its message next to the form, and its field errors under the right fields, so the visitor can fix it. A backend that is down shows the shared error page with "Try again". An empty search says why and offers to remove the filters.

**Q24. How does a traveller review a stay, and why is there a GET endpoint for "my review"?**
On a Completed reservation, Member 6's page shows `<BookingReview>`: a star rating and an optional text. After saving, the review shows with Edit and Delete. To show the saved review (and its id, which edit and delete need) after a reload, the page must be able to read it, so `GET /api/hotel-bookings/:id/review` returns the traveller's review of that reservation or `null` (A-508). Like the other review endpoints, another user's reservation is a 404.

**Q25. What stops a user from reviewing twice, reviewing someone else's stay, or reporting their own review?**
The backend: one review per reservation (a unique index, 409 `REVIEW_ALREADY_EXISTS`), only the owner of a Completed reservation (404 for anyone else, 409 `BOOKING_NOT_COMPLETED` before check-out), and Member 8's report endpoint refuses reports of your own content. The frontend only mirrors this: the form appears only on Completed stays, and the Report button is hidden on your own review using the review's `userId`.

## Hotel moderator dashboard (Milestone 2)
Code: `frontend/app/hotel/` (Member 6 owns `reservations/`), `frontend/components/hotels/manage/`. Tests: `frontend/tests/unit/hotels-manage.test.ts`.

### How it works
- Every page calls `loadMyHotel()`: `requireModerator('HOTEL')` gives the id of the ONE hotel assigned to the account, and `GET /api/hotels/:id` with the moderator's cookies returns its profile, photos, policies and every room, inactive ones too, with their date ranges. The hotel id never comes from the URL, and the backend checks the assignment again on every call (`@AssignedProvider`).
- **`/hotel`:** the hotel name, stars, rating and status, a warning if the hotel is inactive or a room has no bookable dates, and cards to each page (and Member 6's reservations).
- **`/hotel/profile` (HTL-01):** name, address, country and city (the city list follows the country), star class, description and amenities (one per line or comma-separated), then `PATCH /api/hotels/:id`. Photos: up to 5 with Member 1's `<ImageUpload>` (`POST /api/hotels/:id/images`) and Delete with confirmation.
- **`/hotel/policies` (HTL-09, HTL-10):** check-in and check-out times and the refund tiers (add or remove rows, each days-before value once), then `PUT /api/hotels/:id/policies`. A preview shows the tiers as travellers see them.
- **`/hotel/rooms` (HTL-03):** every room with its type, beds, guests, price, status and date ranges, and an add-room form (`POST /api/hotels/:id/rooms`; a duplicate room number shows the backend's 409 under the field). A new room opens its own page so the moderator can add dates.
- **`/hotel/rooms/[id]` (HTL-04 to HTL-06, HTL-08):** edit beds, guests and price; deactivate (with confirmation), reactivate or delete (with confirmation); add, change or remove date ranges; block and lift blocks; and the room night by night for the dates in the URL. Every refusal of the backend (a reservation in the way, overlapping ranges) is shown in the form or the dialog.
- **`/hotel/availability` (HTL-08):** a table of every room (or one room) night by night for up to 62 nights: Available, Booked (with the reference; "awaiting payment" for a hold), Blocked by the moderator, or not open for booking. Each cell has a text label for screen readers, and a list below gives the booked references. Earlier and Later move the window.

### Key decisions
1. **Same pattern as the airline dashboard.** The pages follow Member 3's `/airline` pages (one loader, `<ErrorState>` with the backend's message, Back to dashboard), so the two moderator areas work the same way.
2. **No new backend endpoint.** `GET /api/hotels/:id` already returns inactive rooms and their ranges to the hotel's moderator, and blocks come from the status view (`GET /api/hotels/:id/availability`, which gives each blocked night its `blockId`). The room page lists the blocks in the dates shown (A-509).
3. **The URL holds the dates.** The status view's `from` and `to` are query parameters (default: 14 nights from today in the hotel's city), so Back, Forward, reload and sharing work, and the server renders exactly that window.
4. **The browser mirrors the backend, the backend decides.** The forms check what the DTOs check (whole numbers, prices with 2 decimals, unique tier days, a block not in the past and at most 366 nights, at most 62 nights in the view). Everything that depends on reservations (deactivating, deleting, removing dates, blocking) is decided by the backend, and its message is shown.

**Q26. How does a hotel moderator only ever see and change their own hotel?**
The hotel id comes from the account's assignment (`requireModerator`), not from the URL, and `/hotel` only opens for HOTEL_MODERATOR (Member 1's layout). Every backend call is also checked by `@AssignedProvider(HOTEL)`, so a changed request for another hotel gets 403. A room id in the URL that isn't one of this hotel's rooms is a 404.

**Q27. What happens if the moderator deactivates or deletes a room that has reservations?**
The backend refuses: deactivation and blocking with 409 when a Confirmed or Pending Payment reservation is in the way, deletion with 409 `ROOM_HAS_BEEN_RESERVED` if the room was ever reserved (deactivate it instead). The dialog shows that message and nothing changes. Deactivation also needs a confirmation first (GEN-03).

**Q28. How does the status view work, and why at most 62 nights?**
`GET /api/hotels/:id/availability?from&to` returns every night of every room as AVAILABLE, BOOKED (with the reference) or BLOCKED (a block, or outside every range). The backend limits one view to 62 nights to keep the answer small; the page offers Earlier and Later to move the window, and the form refuses more than 62 nights before asking.

**Q29. Why are dates entered as "first night" and "until (check-out day)"?**
Ranges and blocks are half-open, like a stay: the start is the first night and the end is the day after the last night. 10 to 13 December is 3 nights (the 10th, 11th and 12th). Using the same rule everywhere means a range ending on the 13th and one starting on the 13th touch without overlapping.

## Admin hotels and browser tests (Milestone 2)
Code: `frontend/app/admin/hotels/`, `frontend/components/hotels/admin/`. Tests: `frontend/tests/unit/hotels-admin.test.ts` (unit) and `frontend/e2e/hotels-dashboard.spec.ts` (browser, `npm run e2e`).

### How it works
- **`/admin/hotels` (HTL-01, ACC-15):** only administrators can open it (Member 1's admin layout and `requireRole('ADMIN')`). It reads `GET /api/hotels` with the admin's cookies, so deactivated hotels are listed too, 20 per page.
- **Filters in the URL:** All / Active / Inactive tabs (`isActive`), part of the name (`search`), country and city (the city list follows the country), and the sort (name, stars, rating or newest). Every link (tabs, pages, Clear filters) keeps the rest of the filters, and a hand-edited link with unknown values still shows a list.
- **Each hotel:** first photo, name, Active or Inactive, stars, city and country names, address and rating, with View page (`/hotels/[id]`, which admins can open even when the hotel is deactivated) and Deactivate or Reactivate. That button is Member 2's `ProviderAction` (`PATCH /api/admin/providers/hotel/:id/deactivate`): it asks first and explains what happens to bookings.
- **New hotel:** a form that opens from the top of the page (open by itself when there is no hotel yet). It is the same form as the moderator's `/hotel/profile` (`HotelDetailsForm`) with the same checks, and it sends `POST /api/hotels`. A city that isn't in the country is refused by the backend and shown under City. After creating, the admin assigns the moderator under New moderator (Member 2's page, ACC-13).
- **Browser tests (`e2e/hotels-dashboard.spec.ts`):** run by Member 1's `npm run e2e` on the in-memory, seeded backend.
  1. An admin creates a hotel in the form, finds it with the filters, and deactivates it after confirming.
  2. A brand-new moderator (created through the API for a new hotel, after replacing the temporary password) adds a room, opens dates for it, blocks a night, sees it in both status views, and lifts the block after confirming.
  3. A traveller is sent to `/forbidden` from `/hotel/rooms` and `/admin/hotels`.

### Key decisions
1. **One form for create and edit.** The admin's New hotel form and the moderator's profile form are the same component, so the fields, limits and messages can't drift apart (A-510).
2. **Moderators stay on Member 2's page.** `/admin/hotels` creates and switches hotels; assigning the moderator is ACC-13 on New moderator, which already lists every hotel. The page says so after creating a hotel.
3. **Tests create what they change.** Each browser test makes its own hotel (and moderator), named with "Z" and placed in Riyadh or Tokyo, where no seeded hotel is. Other members' booking tests take the first hotel of `GET /api/hotels` (sorted by name) and expect free seeded rooms, so a test hotel must never come first or show up in their searches.

**Q30. Why can an admin see deactivated hotels on this page when travellers can't?**
The backend decides who asks: `GET /api/hotels` returns deactivated hotels only to an ADMIN (ACC-15) and lets the admin filter with `isActive`; everyone else always gets active hotels only. The page reads the list with the admin's cookies (`serverFetch`), never cached.

**Q31. What happens to existing bookings when the admin deactivates a hotel?**
Member 2's provider endpoint switches the hotel off and notifies its moderators. New bookings are blocked (the hotel leaves search, and its page is a 404 for travellers), while confirmed bookings stay valid. The dialog says this before the admin confirms, and Reactivate undoes it.

**Q32. Why are the filters in the URL instead of in React state?**
The page is server-rendered: the server reads the tab, name, place, sort and page from the URL and asks the backend for exactly that. So Back and Forward, reload, and a shared link all show the same list, and the links work without JavaScript. Only the filter form runs in the browser, to make the city list follow the country.

**Q33. How do the browser tests avoid breaking each other on one shared database?**
They never change seeded data. Each test creates its own hotel (and moderator) with a random suffix, and the hotels are named and placed (Z names, Riyadh and Tokyo) so that other tests' "first hotel" and city searches never meet them. Logins go through the API, as conventions.md asks, and every check is on something visible: a message, a badge, the URL or a row's night counts.
