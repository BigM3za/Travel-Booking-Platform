# Requirements traceability

This is the live checklist of every requirement ID in the official Excel (`Final_ SP1_Reviewed_Requirements.xlsx`): 104 mandatory and 11 bonus.

- The full verbatim text of each requirement is in [requirements.md](requirements.md).
- Interpretations are in [assumptions.md](assumptions.md).
- Owners come from `docs/team-work-plan.pdf`. Owners marked **(confirmed)** are for IDs the work plan doesn't cover; the Team Leader confirmed them on 2026-10-30.
- Endpoints come from PDF §8 and the work plan. Endpoints marked **(confirmed)** are needed by the Excel but weren't in PDF §8; the Team Leader confirmed them on 2026-10-30.
- Work plan v2 (`docs/team-work-plan.pdf`, 2026-10-30) matches this file: it uses the Excel IDs, the owners and the endpoints listed here.
- Phase 1 (2026-10-30): the schemas for every entity exist (`docs/data-model.md`, `backend/src/*/schemas/`). Statuses stay `Not started` until each owner builds and tests the endpoints.
- Phase 2 (2026-10-30): the NestJS skeleton, shared conventions ([api-conventions.md](../contracts/api-conventions.md)), seed and test setup exist. GEN-12 is done; GEN-02, GEN-05, GEN-13, ACC-18 and FLT-02 are in progress.
- Official update (2026-11-03, applied 2026-11-06): the instructors updated the PDF, the Excel and the reference datasets (assumptions.md A-57). The seed now uses the official airport time zones and the Frankfurt rows. The same 115 IDs, with no status changes.
- Phase 3 (2026-10-30): the shared services exist ([shared-services.md](../contracts/shared-services.md)). GEN-01, GEN-07, GEN-08 and ITN-18 are in progress, waiting on their owners' endpoints.

**Status values:**
- `Not started`, `In progress`, `Done`: backend work for Milestone 1.
- `Milestone 2 (frontend)`: nothing to build in the backend beyond what is noted.
- `Deferred (bonus)`: optional, not built until the Team Leader enables bonuses.

Every owner updates their own rows when they open a PR.

## Accounts & Admin

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| ACC-01 | Mandatory | POST /api/auth/register | Member 2 | Name, unique email (case-insensitive), password of ≥ 8 chars with ≥ 1 letter and ≥ 1 digit, and a mandatory terms/privacy consent. Field-level 400 errors for an invalid or taken email, a weak password or missing consent. A role is never accepted from the body. | Implemented and tested on member-2; leader review/merge pending |
| ACC-04 | Mandatory | POST /api/auth/login, GET /api/auth/me | Member 2 | Login works for user, admin and both moderator roles and returns the role (for the role's home page). Generic "invalid email or password" on failure. Distinct "account suspended" message. | Implemented and tested on member-2; leader review/merge pending |
| ACC-05 | Mandatory | POST /api/auth/login | Member 2 | 5 consecutive failed attempts lock the account for 15 min with a lockout message. A successful login resets the counter. | Implemented and tested on member-2; leader review/merge pending |
| ACC-06 | Mandatory | POST /api/auth/logout; POST /api/auth/refresh (confirmed) | Member 2 | Logout clears the auth cookies and revokes the refresh token on the server. A session expires after 30 min with no authenticated request. | Implemented and tested on member-2; leader review/merge pending |
| ACC-07a | Mandatory | POST /api/admin/users/:id/reset-password | Member 2 | Admin sets a temporary password for a user or moderator. The account must set a new valid password at its next login. Audit-logged. | Implemented and tested on member-2; leader review/merge pending |
| ACC-08 | Mandatory | PATCH /api/auth/change-password | Member 2 | Requires the correct current password. The new password follows the ACC-01 rules. | Implemented and tested on member-2; leader review/merge pending |
| ACC-09 | Mandatory | GET /api/users/me, PATCH /api/users/me | Member 2 | Edit name, phone and preferred currency (from the supported list). Nothing is saved unless every field is valid. | Implemented and tested on member-2; leader review/merge pending |
| ACC-10 | Mandatory | All protected endpoints (401 for guests) | Member 2 (confirmed) | Backend: guests calling a restricted action (book, review, post) get 401. The redirect to login and back is Milestone 2 (frontend). | Backend guard implemented/tested on member-2; frontend redirect remains Milestone 2 |
| ACC-11 | Mandatory | All booking and private itinerary endpoints | Member 2 (guards, ownership helper); Members 4, 6, 7 apply them | Bookings and private itineraries are owner-only. Admins can view all bookings. Moderators see bookings of their own airline or hotel only. Others get 403/404. | Member 2 guards/helpers implemented and tested; booking owners must apply them; leader review pending |
| ACC-12 | Mandatory | DELETE /api/users/me | Member 2 | Self-deactivation after confirmation. Blocked while the user has upcoming Confirmed bookings. A deactivated user can't log in. Their posts and public itineraries are hidden; their comments and reviews show "Deleted user". | Account deactivation and itinerary visibility implemented/tested; post/comment/review display remains with Members 5/8 |
| ACC-13 | Mandatory | POST /api/admin/moderators | Member 2 | Admin creates a hotel or airline moderator (name, email, role) linked to exactly one hotel or airline, with a temporary password. The password must be changed at first login. Audit-logged. | Implemented and tested on member-2; leader review/merge pending |
| ACC-14 | Mandatory | GET /api/admin/accounts | Member 2 | Paginated list of accounts (name, email, role, status, registration date). Search by name or email; filter by role and status. | Implemented and tested on member-2; leader review/merge pending |
| ACC-15 | Mandatory | PATCH /api/admin/accounts/:id/suspend, PATCH /api/admin/accounts/:id/reactivate; PATCH /api/admin/providers/:type/:id/deactivate and /reactivate (confirmed) | Member 2 | Suspend or reactivate a moderator (a suspended moderator can't log in). Separately, deactivate or reactivate a hotel or airline: its listings are hidden from search and can't be booked, and Confirmed bookings stay valid. Affected parties are notified in-app. Audit-logged. | Admin account/provider endpoints implemented/tested; search/hold/payment enforcement remains with Members 3-6 |
| ACC-16 | Mandatory | PATCH /api/admin/accounts/:id/suspend, PATCH /api/admin/accounts/:id/reactivate | Member 2 | Suspend or reactivate registered users. A suspended user can't log in (checked on every request). Bookings stay valid; content stays visible unless hidden via GEN-10. Audit-logged. | Implemented and tested on member-2; leader review/merge pending |
| ACC-17 | Mandatory | GET /api/admin/bookings | Member 2 | Read-only list of all flight and hotel bookings (reference, user, provider, dates, amount, status). Filter by type, status and date range. Paginated. | Implemented and tested on member-2; leader review/merge pending |
| ACC-18 | Mandatory | None (seed script) | Member 1 (confirmed) | Admin accounts exist only through seeding. There is no admin self-registration path. | In progress (admins seeded; Member 2's register must never accept a role) |

## Flights

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| FLT-01 | Mandatory | POST /api/airlines, GET /api/airlines/:id, PATCH /api/airlines/:id; POST /api/airlines/:id/logo (confirmed) | Member 3 | Admin creates an airline. Its assigned airline moderator edits name, code and logo (1 logo, GEN-08). | Done |
| FLT-02 | Mandatory | GET /api/airports | Member 3 (endpoint, confirmed) + Member 1 (seed, confirmed) | Read-only airport list (IATA code, name, city, country, IANA time zone) loaded at setup. Flight creation and search accept only these airports. | Done |
| FLT-03 | Mandatory | POST /api/flights | Member 3 | Flight number, airports, departure and arrival in each airport's local time, stored in UTC. Reject identical airports, arrival not after departure (UTC), departure in the past, and a duplicate flight number for the same airline on the same departure date. | Done |
| FLT-04 | Mandatory | POST /api/flights/:id/cabins, PATCH /api/flights/:id/cabins/:cabinId | Member 3 | Cabins from {Economy, Premium Economy, Business, First}, each at most once per flight. Each has a seat count (integer > 0), price (> 0), free bag count and max kg per bag. | Done |
| FLT-05 | Mandatory | PATCH /api/flights/:id, PATCH /api/flights/:id/cabins/:cabinId | Member 3 | Edit times, cabin prices and seat counts of own Scheduled flights. Airports are locked once the flight has any booking. Seats can't go below booked + held. Price changes don't touch existing bookings. A time change notifies passengers with Confirmed bookings. | Done |
| FLT-06 | Mandatory | POST /api/flights/:id/cancel | Member 3 (with Members 4 and 6 for refunds) | Cancel a Scheduled flight after confirmation. The flight becomes Cancelled and hidden from search. All Confirmed bookings become Cancelled with a 100% refund (PAY-03). Pending holds are released. Passengers are notified. | In progress, Member 4 hook ready. Member 3 to call `cancelBookingsForFlight` inside `POST /api/flights/:id/cancel`, then call `processProviderCancellationRefunds` after commit and send passenger notifications. |
| FLT-08 | Mandatory | PUT /api/airlines/:id/baggage-policy | Member 3 | Price per extra bag (> 0) and max extra bags per passenger (≥ 0). An extra bag's max weight equals the cabin's free-bag max weight. | Done |
| FLT-09 | Mandatory | PUT /api/airlines/:id/cancellation-policy | Member 3 | Tiers with a unique days-before-departure threshold (integer ≥ 0) and a refund % (0-100). Use the tier with the highest threshold ≤ days remaining; if none applies, the refund is 0%. | Done |
| FLT-11 | Mandatory | GET /api/flights/search, GET /api/airports | Member 3 | Search by from/to airport, departure date (local date at the departure airport) and passengers. Returns Scheduled flights of active airlines with enough seats (total − booked − held), or "no flights found". | Done |
| FLT-12 | Mandatory | GET /api/flights/search; POST /api/flight-bookings/hold, POST /api/flight-bookings | Member 3 (search); Member 4 (booking rules, confirmed split) | (a) Round trip: outbound and return options, one booking with 2 segments, one payment and one reference; cancelled as a whole with the outbound tier. (b) Adult 12+, child 2-11 (each pays the fare and takes a seat), infant < 2 (10% of the fare, no seat). At least 1 adult, infants ≤ adults, type checked against the date of birth. (c) Optional cabin filter. | Done (search and cabin filtering: Member 3; round-trip holds, passenger rules and pricing, one booking/reference/payment, and outbound-tier cancellation: Member 4). |
| FLT-15 | Mandatory | GET /api/flights/search | Member 3 | Inclusive min/max price filter that keeps the other criteria. Error if min > max. Sort by price, duration or departure time. | Done |
| FLT-17 | Mandatory | GET /api/flights/:id | Member 3 | Airline, flight number, airports, local departure and arrival times, duration, and each cabin with price, seats remaining and baggage allowance, plus the airline's cancellation policy. | Done |
| FLT-19 | Mandatory | POST /api/flight-bookings/hold; POST /api/flight-bookings | Member 4 | Per passenger: full name, date of birth, passport/ID. Optional extra bags (count and weight) up to the airline's maximum. Baggage fees are added to the total. | Done (passenger details, age/type validation, baggage limits and pricing are stored before payment; focused booking tests pass). |
| FLT-21 | Mandatory | GET /api/flight-bookings/:id (summary before payment) | Member 4 | A summary of the flight, passengers, baggage and total is available before payment. | Done (owner-only pre-payment summary, passenger/baggage pricing, and document-number redaction). |
| FLT-22 | Mandatory | POST /api/flight-bookings/hold | Member 4 | Atomic seat reservation, only if enough seats remain. Creates a Pending Payment booking held for 10 min. If the hold expires, the booking becomes Expired and the seats are released. Concurrent requests never oversell. | Done (transactional holds, 10-minute expiry/release, stale-access guard and concurrency coverage). |
| FLT-23 | Mandatory | GET /api/flight-bookings/:id/e-ticket; confirmed via POST /api/payments/webhook | Member 4 (+ Member 6 payment flow) | After verified payment: Confirmed, held seats become booked, a unique reference is generated, an in-app notification is sent, and a downloadable e-ticket (PDF) is available. | Done (verified payment confirms the booking, transfers seats, assigns a reference and notifies; owner-only PDF e-ticket includes local and UTC times; focused e2e coverage passes). |
| FLT-25 | Mandatory | GET /api/flight-bookings, GET /api/flight-bookings/:id | Member 4 | Own bookings grouped Upcoming / Past / Cancelled, with reference, flight, date, passengers, cabin and status; expired bookings are explicitly retrievable with `status=EXPIRED` (A-36, A-400, A-401, A-402). Full details available. | Done (owner-scoped list/detail, grouping, explicit expired retrieval and pagination are implemented and e2e-covered). |
| FLT-26 | Mandatory | POST /api/flight-bookings/:id/cancel | Member 4 | Cancel own Confirmed booking before departure after seeing the refund from the FLT-09 tiers. Cancelled, seats return to inventory, a refund is created (PAY-03). Blocked after departure. | Done (two-step refund quote/confirmation, quote-change guard, transactional booking and seat cancellation, and Member 6 refund hooks are integrated; focused e2e coverage passes). |
| FLT-29 | Mandatory | GET /api/flights/:id/bookings, GET /api/flights/:id/passengers/export | Member 4 | Moderator of the flight's airline only. Per-flight bookings (reference, passenger names, cabin, seats, status Confirmed or Cancelled), seats remaining per cabin, and a CSV passenger export. | Done (assigned moderator authorization, Confirmed/Completed/Cancelled list and CSV, pagination, escaping and formula protection are implemented and e2e-covered). |
| FLT-30 | Mandatory | GET /api/flights/:id, GET /api/flights/search, PATCH /api/flights/:id (status rules) | Member 3 (confirmed) | Status is Scheduled, Cancelled or Departed. A flight becomes Departed once its departure time passes. Only Scheduled flights are searchable, editable or bookable. | Done |

## Hotels

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| HTL-01 | Mandatory | POST /api/hotels, PATCH /api/hotels/:id; POST /api/hotels/:id/images, DELETE /api/hotels/:id/images/:imageId (confirmed) | Member 5 | Admin creates a hotel. Its assigned hotel moderator edits name, address, city and country (reference data), description, photos (≤ 5, GEN-08), star class and amenities. | Done (PR feature/HTL-01-hotel-profile; e2e test/e2e/hotels-profile.e2e-spec.ts; A-500, A-501). Audit entry for hotel creation waits for the HOTEL_CREATED AuditAction (Member 1) |
| HTL-02 | Mandatory | GET /api/hotels/:id | Member 5 | Profile, photos, amenities, check-in/out times, cancellation policy, average rating, reviews, and available rooms when dates are given. | Done: profile (PR feature/HTL-01-hotel-profile), available rooms for dates (PR feature/HTL-11-hotel-search), newest reviews (PR feature/HTL-23-reviews); e2e hotels-profile, hotels-search, hotels-reviews |
| HTL-03 | Mandatory | POST /api/hotels/:id/rooms | Member 5 | Room number/name unique within the hotel, type, beds, max occupancy (≥ 1), price per night (> 0). | Done (PR feature/HTL-01-hotel-profile; e2e test/e2e/hotels-profile.e2e-spec.ts) |
| HTL-04 | Mandatory | POST /api/hotels/:id/rooms/:roomId/availability | Member 5 | Bookable date ranges per room. Ranges must not overlap. | Done (PR feature/HTL-03-rooms-availability; e2e test/e2e/hotels-availability.e2e-spec.ts; A-502) |
| HTL-05 | Mandatory | PATCH /api/hotels/:id/rooms/:roomId, PATCH /api/hotels/:id/rooms/:roomId/availability | Member 5 | Edit beds, occupancy, price and availability. Price changes don't touch existing reservations. Availability can't be removed for dates with confirmed reservations. | Done: room fields (PR feature/HTL-01-hotel-profile) and availability edits (PR feature/HTL-03-rooms-availability; e2e test/e2e/hotels-availability.e2e-spec.ts; A-503) |
| HTL-06 | Mandatory | PATCH /api/hotels/:id/rooms/:roomId/availability, PATCH /api/hotels/:id/rooms/:roomId, DELETE /api/hotels/:id/rooms/:roomId | Member 5 | Block date ranges and deactivate or delete rooms. Rejected if this overlaps a Confirmed or Pending Payment reservation. Deactivated rooms are excluded from search. Delete only rooms that were never reserved. | Done (PR feature/HTL-03-rooms-availability; e2e test/e2e/hotels-availability.e2e-spec.ts, incl. parallel block and block-vs-hold tests; A-25, A-503). Audit entries for room delete/deactivate/block wait for the AuditAction values (Member 1) |
| HTL-08 | Mandatory | GET /api/hotels/:id/availability | Member 5 | Per room, for a date range: Available, Booked (with reservation reference) or Blocked. | Done (PR feature/HTL-03-rooms-availability; e2e test/e2e/hotels-availability.e2e-spec.ts; A-48, A-503) |
| HTL-09 | Mandatory | PUT /api/hotels/:id/policies | Member 5 (confirmed) | Standard check-in and check-out times, shown on the hotel page and the booking summary. | Done (PR feature/HTL-01-hotel-profile; e2e test/e2e/hotels-profile.e2e-spec.ts) |
| HTL-10 | Mandatory | PUT /api/hotels/:id/policies | Member 5 | Tiers with a unique days-before-check-in threshold (integer ≥ 0) and a refund % (0-100), using the FLT-09 selection rule. | Done (PR feature/HTL-01-hotel-profile; e2e test/e2e/hotels-profile.e2e-spec.ts) |
| HTL-11 | Mandatory | GET /api/hotels/search | Member 5 | Search by city or country, check-in, check-out, guests and rooms (default 1). Active hotels with ≥ N rooms free for the whole stay whose combined max occupancy covers the guests. Check-out after check-in; check-in not in the past. | Done (PR feature/HTL-11-hotel-search; e2e test/e2e/hotels-search.e2e-spec.ts; A-02, A-26, A-504) |
| HTL-12 | Mandatory | GET /api/hotels/search | Member 5 | Inclusive min/max price per night (cheapest qualifying room). Min average rating 1-5 (unrated hotels are excluded when this is set). Sort by that price or by rating. | Done (PR feature/HTL-11-hotel-search; e2e test/e2e/hotels-search.e2e-spec.ts; A-504) |
| HTL-15 | Mandatory | GET /api/hotels/:id/rooms/available | Member 5 | All rooms free for the dates, with type, beds, max occupancy, price per night and total stay price, selectable for booking. | Done (PR feature/HTL-11-hotel-search; e2e test/e2e/hotels-search.e2e-spec.ts; A-504). findFreeRooms exported for Member 6 |
| HTL-16 | Mandatory | POST /api/hotel-bookings | Member 6 | One or more rooms in the same hotel and dates in one reservation. Adults and children (0-17) per room, ≥ 1 adult per reservation, occupancy never exceeded. Total = Σ nights × the room's price at booking time. | In progress (atomic hold and snapshot e2e coverage added; remaining acceptance and edge-case tests needed) |
| HTL-17 | Mandatory | POST /api/payments/webhook, GET /api/hotel-bookings/:id | Member 6 (confirmed) | After verified payment, all rooms become Confirmed, a unique reference is generated and an in-app notification with the details is sent. | In progress (signed webhook confirmation, reference, notification, failed payment, duplicate delivery and duplicate-charge refund are e2e tested; invalid amount/currency and late-payment event cases remain) |
| HTL-18 | Mandatory | POST /api/hotel-bookings | Member 6 | All rooms are held together for 10 min as one Pending Payment reservation (transaction). Any overlap with Confirmed, an unexpired hold or a blocked range rejects everything. When the hold expires, the reservation becomes Expired and the rooms are released. Valid dates are required. | In progress (atomic rollback, concurrent room claims, expiry/release and Cairo/New York calendar-date handling are e2e tested; other conflict and date cases remain) |
| HTL-20 | Mandatory | GET /api/hotel-bookings, GET /api/hotel-bookings/:id | Member 6 | Own reservations grouped Upcoming / Past / Cancelled, with reference, hotel, rooms, dates, guests, total and status. | In progress (owner list/detail and cross-owner denial are e2e tested; remaining grouping and pagination cases remain) |
| HTL-21 | Mandatory | POST /api/hotel-bookings/:id/cancel | Member 6 | Cancel own Confirmed reservation as a whole before the check-in date, after seeing the HTL-10 refund on the full total. Cancelled, rooms released, refund created (PAY-03). No partial cancellation. | In progress (hotel cancellation, policy refund, inventory release, same-day deadline, local refund-tier dates and failed refund notification are e2e tested; zero-refund case remains) |
| HTL-22 | Mandatory | GET /api/hotels/:id/reservations | Member 6 | Moderator of that hotel only: reservations with guest, dates and status. | In progress (assigned moderator access and wrong-role denial are e2e tested; pagination and assignment edge cases remain) |
| HTL-23 | Mandatory | POST /api/hotel-bookings/:id/review, PATCH /api/reviews/:id, DELETE /api/reviews/:id | Member 5 (reviews); Member 6 (Completed transition) | Confirmed becomes Completed after the check-out date. One rating (1-5) and an optional review (≤ 1000 chars) per Completed reservation, by its owner, editable and deletable. The average rating is recalculated. | Done for Member 5 (PR feature/HTL-23-reviews; e2e test/e2e/hotels-reviews.e2e-spec.ts; A-49, A-505). Completed transition by Member 6 |
| HTL-24 | Mandatory | GET /api/hotels/:id/reviews | Member 5 | Average rating, number of ratings and reviews (newest first, paginated). | Done (PR feature/HTL-23-reviews; e2e test/e2e/hotels-reviews.e2e-spec.ts; A-49, A-505) |

## Payments & Policies

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| PAY-01 | Mandatory | POST /api/payments, POST /api/payments/:id/retry, GET /api/payments/:id, POST /api/payments/webhook | Member 6 | Pay a Pending Payment booking within its hold, using Stripe test PaymentIntents (no card data on the backend). Confirmed only after the webhook verifies success. Retry is allowed until the hold expires; on expiry the PaymentIntent is cancelled. Only the Stripe ID, amount, currency and status are stored. | In progress (card-only create, owner read, duplicate-attempt denial, retry after failure, invalid signature, signed success and failure, duplicate delivery, expiry cancellation and succeeded-intent refund are e2e tested; late-payment-event and live Stripe verification remain) |
| PAY-02 | Mandatory | GET /api/bookings/:type/:id/policies, POST /api/bookings/:type/:id/accept-policies | Member 6 | Show the policies (airline: cancellation and baggage; hotel: cancellation and check-in/out times). Payment is blocked until they are accepted. Acceptance is stored with a timestamp (plus a copy or version of the policy). | In progress (hotel policy snapshot and payment block before acceptance are e2e tested; flight and invalid acceptance cases remain) |
| PAY-03 | Mandatory | GET /api/refunds/:id (+ refund created by the cancel endpoints) | Member 6 | Every cancellation with a positive refund goes through the Stripe Refunds API, is recorded with status Pending, Refunded or Failed, appears on the booking details, and notifies the user. | In progress (hotel and flight refund-service paths, owner lookup, Stripe failure state/notification, and success notifications are e2e tested; Member 4 cancellation integration remains) |
| PAY-04 | Mandatory | All price, payment and refund fields | Member 6 (confirmed), with Member 1 (config) | Single platform currency for all flight and hotel prices, payments and refunds: **USD** (confirmed, A-06). | In progress (hotel payment and refund amounts are e2e tested in USD; flight paths and remaining currency checks need coverage) |

## Itineraries

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| ITN-01 | Mandatory | POST /api/itineraries, PATCH /api/itineraries/:id, DELETE /api/itineraries/:id | Member 7 | Title (required, ≤ 100 chars), ≥ 1 country from the predefined list, start date. Private by default. Delete after confirmation; it leaves public search and other users' clones are unaffected. | Done (auth wiring pending Member 2) |
| ITN-03 | Mandatory | GET /api/itineraries, GET /api/itineraries/:id | Member 7 | Own itineraries (title, countries, start date, days, visibility), most recently updated first. Full details available. | Done (auth wiring pending Member 2) |
| ITN-05 | Mandatory | POST /api/itineraries/:id/days, PATCH /api/itineraries/:id/days/:dayId | Member 7 | Add days and edit each day's city (reference list) and notes. Sequential numbering; date = start date + position. At most 60 days. | Done (auth wiring pending Member 2) |
| ITN-07 | Mandatory | DELETE /api/itineraries/:id/days/:dayId | Member 7 | Delete a day after confirmation. The remaining days are renumbered, and dates and budget totals are recalculated. | Done (auth wiring pending Member 2) |
| ITN-08 | Mandatory | PATCH /api/itineraries/:id/days/reorder | Member 7 | Move a day. Numbering, dates and city groupings are recalculated. | Done (auth wiring pending Member 2) |
| ITN-09 | Mandatory | POST /api/itineraries/:id/days, GET /api/itineraries/:id, GET /api/itineraries/:id/budget-summary | Member 7 (confirmed; see note below) | Every day requires a city. Consecutive days in the same city are shown as a group with its day count and budget subtotal. | Done (auth wiring pending Member 2) |
| ITN-10 | Mandatory | POST /api/itineraries/:id/days/:dayId/activities, PATCH /api/activities/:id, DELETE /api/activities/:id | Member 7 | Activities with name, description, optional time and optional cost. | Done (auth wiring pending Member 2) |
| ITN-12 | Mandatory | POST /api/activities/:id/images, DELETE /api/activities/:id/images/:imageId | Member 7 (+ Member 1 upload validation) | Attach and remove activity images under GEN-08 (JPG/PNG, ≤ 5 MB, ≤ 5 per activity). | Done (auth wiring pending Member 2) |
| ITN-14 | Mandatory | POST /api/itineraries/:id/days/:dayId/budgets, PATCH /api/budgets/:id, DELETE /api/budgets/:id, GET /api/itineraries/:id/budget-summary | Member 7 | Non-negative entries per day in food, accommodation, in-city transport and activities, each in a selected currency. Totals by category and by day include activity costs (under Activities) and intercity transport (ITN-16). | Done (auth wiring pending Member 2) |
| ITN-16 | Mandatory | POST /api/itineraries/:id/transport-costs, PATCH /api/transport-costs/:id, DELETE /api/transport-costs/:id | Member 7 | Transport cost entries: mode, from-city, to-city, amount, currency, day. | Done (auth wiring pending Member 2) |
| ITN-18 | Mandatory | GET /api/itineraries/:id/budget-summary | Member 7 (+ Member 1 ExchangeRatesService) | All budget amounts are converted to the user's preferred currency (supported list). Rates are fetched once per day, cached in the DB, and the rate date is shown. If the API is down, the last cached rates are used. Booking prices aren't converted. | Done (auth wiring pending Member 2) |
| ITN-20 | Mandatory | PATCH /api/itineraries/:id | Member 7 | Visibility Public or Private. Public itineraries appear in shared search and are read-only to others. Setting Private removes it immediately. | Done (auth wiring pending Member 2) |
| ITN-21 | Mandatory | GET /api/itineraries/public/search, GET /api/itineraries/public/:id, POST /api/itineraries/:id/clone | Member 7 | Keyword search on title, country or city; filters by duration (min/max days) and country/city; read-only view with author, days, activities and budget. Clone: all days, activities and budgets, private, credits the author, independent of the original. | Done (auth wiring pending Member 2) |
| ITN-25 | Mandatory | GET /api/itineraries/:id/hotels | Member 5 (confirmed) | For a chosen city group: hotels available from the group's first day to the day after its last, for the guest and room counts entered, reusing HTL-11. Owner-only. | Done (PR feature/HTL-11-hotel-search; e2e test/e2e/hotels-search.e2e-spec.ts; A-504) |
| ITN-26 | Mandatory | GET /api/itineraries/:id/flights | Member 3 | One-way or round-trip search from a chosen origin to any airport in the first day's city. Outbound defaults to the start date and return to the last day's date. Reuses FLT-11/12. Owner-only. | Done. GET /api/itineraries/:id/flights is in the flights module. e2e test/e2e/itinerary-flights.e2e-spec.ts. A-312, A-313. Leader review pending |

## Blog

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| BLG-01 | Mandatory | POST /api/posts | Member 8 | Required title and body, optional tags and images, saved as Draft or Published. Published posts appear in the author's blog and in search. | Done: implemented and e2e-tested (`test/e2e/blog-posts.e2e-spec.ts`); images are added via BLG-10 (A-800) |
| BLG-02 | Mandatory | GET /api/posts, GET /api/posts/:id | Member 8 | Paginated list of published posts, filterable by tag. Post page with title, author, date, body, tags, images, like count and comments. Like, comment and report require login. | Done: list, tag filter and post page with like count and comments; reporting is GEN-09 |
| BLG-03 | Mandatory | GET /api/posts/mine | Member 8 | Own posts including drafts, with title, status, date, like count and comment count. | Done: implemented and e2e-tested |
| BLG-04 | Mandatory | PATCH /api/posts/:id, DELETE /api/posts/:id | Member 8 | Only the author edits or deletes. | Done: implemented and e2e-tested (A-802) |
| BLG-05 | Mandatory | POST /api/posts/:id/comments | Member 8 | Comments on published posts only, non-empty and ≤ 500 chars, in chronological order. | Done: implemented and e2e-tested (`test/e2e/blog-comments-likes.e2e-spec.ts`) |
| BLG-06 | Mandatory | POST /api/posts/:id/like, DELETE /api/posts/:id/like | Member 8 | At most one like per user per post (unique index). Unlike allowed. The count stays consistent. | Done: unique index + transaction; e2e and concurrency tests |
| BLG-07 | Mandatory | PATCH /api/comments/:id, DELETE /api/comments/:id | Member 8 | Users edit and delete only their own comments. | Done: implemented and e2e-tested |
| BLG-08 | Mandatory | POST /api/posts, PATCH /api/posts/:id, GET /api/tags/:tag/posts | Member 8 | ≤ 5 tags of ≤ 30 chars each, editable later. Tags are searchable and list the matching posts. | Done: tag limits, editing and `GET /api/tags/:tag/posts`; e2e-tested |
| BLG-09 | Mandatory | GET /api/posts (search) | Member 8 | Keyword in title, tags or author name. Returns title, author, date and excerpt, or "no results". Ordered by likes + comments descending, then newest first. | Done: `GET /api/posts?q=` on title, tags and author name, interaction score then newest (A-804); e2e-tested |
| BLG-10 | Mandatory | POST /api/posts/:id/images, DELETE /api/posts/:id/images/:imageId | Member 8 (+ Member 1 upload validation) | Attach and remove post images under GEN-08 (≤ 5 per post). | Done: add and remove images via the shared UploadsService, max 5 (GEN-08); e2e-tested |
| BLG-12 | Mandatory | GET /api/authors/:id | Member 8 | Public author page: name, join date, published posts and public itineraries (from Member 7's data). | Done: name, join date, published posts and public itineraries (A-805); e2e-tested (`test/e2e/blog-discovery.e2e-spec.ts`) |

## Cross-cutting

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| GEN-01 | Mandatory | GET /api/notifications, PATCH /api/notifications/:id/read (unread count included) | Member 1 (confirmed; the work plan says "GEN, see Excel") | In-app notifications with an unread count, a list and mark-as-read. Sent for booking confirmation, cancellation and refund, flight schedule change, and account or provider suspension. Every module calls NotificationsService. | In progress (service and both endpoints done and tested; live once Member 2's guard sets request.user; each module sends its events) |
| GEN-02 | Mandatory | All endpoints (global ValidationPipe and error shape) | Member 1 (confirmed), every member's DTOs | Backend: every validation error names the field and the message so forms can show it. Showing it on the forms is Milestone 2 (frontend). | In progress (global ValidationPipe with field-level errors done; each module's DTOs to come) |
| GEN-03 | Mandatory | None | Milestone 2 (frontend), all members | Confirmation before delete and cancel happens in the UI. The backend endpoints simply perform the action. | Milestone 2 (frontend) |
| GEN-04 | Mandatory | None (lists return an empty envelope) | Milestone 2 (frontend), all members | Friendly empty states are UI. The backend returns an empty `items` array with a total of 0, not an error. | Milestone 2 (frontend) |
| GEN-05 | Mandatory | Every list endpoint (shared pagination DTO) | Member 1 (confirmed), every member's lists | Every list is paginated with page size 10. | In progress (ListQueryDto, paginate() and envelope done, page size 10; each module's lists to come) |
| GEN-06 | Mandatory | GET /api/flights/:id, GET /api/flights/search, booking responses | Member 3 (confirmed); Member 4 for booking and e-ticket views | Flight times are returned in each airport's local time zone (alongside UTC). | Done for Members 3 and 4: flight responses and booking summaries retain UTC and add airport-local times; e-ticket PDFs include local and UTC times. Missing/invalid zones yield null local fields with a warning. |
| GEN-07 | Mandatory | GET /api/admin/audit-logs | Member 1 (AuditLogService); Member 2 (endpoint); Members 2 and 8 write entries | Audit log of admin actions (suspensions, deletions, and moderator creation, reactivation and password reset per the work plan). | Shared service plus Member 2 endpoint/admin audit calls tested; Member 8 moderation entries (REPORT_DISMISSED, CONTENT_HIDDEN, CONTENT_UNHIDDEN, CONTENT_DELETED) done and e2e-tested |
| GEN-08 | Mandatory | POST /api/activities/:id/images, POST /api/posts/:id/images, POST /api/hotels/:id/images (confirmed), POST /api/airlines/:id/logo (confirmed) | Member 1 (upload validation service); Members 3, 5, 7, 8 (their endpoints) | JPG or PNG only, ≤ 5 MB each, ≤ 5 images per post, activity or hotel, 1 logo per airline. Stored on the server and served by URL. Anything else is rejected with an error. | Airline logo done (Member 3). Others: In progress (upload validation, storage and serving done and tested; owners' image endpoints to come) |
| GEN-09 | Mandatory | POST /api/reports, GET /api/admin/reports | Member 8 | A registered user reports a post, comment, review or itinerary with a reason, at most once per item (unique index). | Done for POST and COMMENT (e2e-tested, `test/e2e/moderation.e2e-spec.ts`, A-806); REVIEW and ITINERARY answer 501 until Members 5 and 7 register their handler (content-moderation.md §3) |
| GEN-10 | Mandatory | GET /api/admin/reports, PATCH /api/admin/reports/:id, DELETE /api/admin/content/:type/:id; PATCH /api/admin/content/:type/:id/hide (confirmed) | Member 8 (with Members 5 and 7 for reviews and itineraries) | Admin lists open reports and dismisses, hides or deletes. Admin can also hide or delete any post, comment, review or itinerary directly. Hidden content is visible only to its author and admins. Audit-logged. | Done for POST and COMMENT: report queue, dismiss/hide/delete, direct hide/unhide/delete, audit-logged, e2e-tested; REVIEW and ITINERARY wait on Members 5 and 7 (content-moderation.md §3) |
| GEN-11 | Mandatory | Flight and hotel booking endpoints, payment webhook | Member 6 (confirmed; payment contract), with Member 4 | Lifecycle: Pending Payment → Confirmed → Completed, plus Pending Payment → Expired (hold timeout) and Confirmed → Cancelled. No other transitions. | Member 4 flight lifecycle done: verified payment confirmation, timeout expiry/release, completion job, user cancellation/refund and provider-cancellation hook. Member 6 owns hotel lifecycle status. |
| GEN-12 | Mandatory | Seed script; GET /api/countries, GET /api/cities?countryCode=, GET /api/currencies, GET /api/attractions?cityId= (confirmed, A-40, A-11) | Member 1 (confirmed) | Seed airports, cities, countries and supported currencies at setup, with the original IDs. | Done (seed + GET /api/countries, cities, currencies, attractions; e2e tested; updated to the 2026-11-03 official data: 8 countries, 8 cities, 8 airports, 8 attractions, 7 currencies) |
| GEN-13 | Mandatory | All endpoints | Member 1 (confirmed; global pipe and filter) + every member; Member 2 for password hashing | All validation, business rules and authorisation are enforced on the backend. Passwords are stored only as salted hashes. | In progress (backend validation pipe and error filter done; password hashing helper ready for Member 2) |
| ACC-19 | Mandatory | All authenticated endpoints, GET /api/auth/me | Member 2 (confirmed) | Access and refresh tokens only in httpOnly, Secure (in production), SameSite cookies. Never in a response body. The current user comes from /auth/me. | Implemented and tested on member-2; leader review/merge pending |
| GEN-14 | Mandatory | None | Milestone 2 (frontend), all members | Information architecture and navigation. | Milestone 2 (frontend) |
| GEN-15 | Mandatory | None | Milestone 2 (frontend), all members | An intuitive, efficient interface. | Milestone 2 (frontend) |
| GEN-16 | Mandatory | None (backend provides clear error messages) | Milestone 2 (frontend), all members | Loading, success and error feedback; responsive layout. Backend part: understandable error messages (covered by GEN-02 and GEN-13). | Milestone 2 (frontend) |
| GEN-17 | Mandatory | None | Milestone 2 (frontend), all members | Consistent visual design. | Milestone 2 (frontend) |

## Bonus (optional: don't build until the Team Leader enables bonuses)

| ID | Mandatory/optional | Endpoint(s) | Owner | Acceptance criteria summary | Status |
|---|---|---|---|---|---|
| ACC-02 | Optional (bonus) | GET /api/auth/verify-email | Member 2 | Email verification link after registration. Booking is blocked until verified. | Deferred (bonus) |
| ACC-07 | Optional (bonus) | POST /api/auth/forgot-password, POST /api/auth/reset-password | Member 2 | Email reset link: expires in 30 min, single-use, invalidated by a newer request. The response never reveals whether the email exists. | Deferred (bonus) |
| GEN-01-B | Optional (bonus) | None (email side of NotificationsService) | Member 1 (confirmed) | GEN-01 notifications and moderator invitations are also sent by SMTP email, using a test inbox in development. | Deferred (bonus) |
| FLT-27 | Optional (bonus) | PATCH /api/flight-bookings/:id/change-flight | Member 4 | Change date or flight (same route and cabin), paying the fare difference or getting the lower fare refunded, subject to seats. | Deferred (bonus) |
| FLT-28 | Optional (bonus) | PATCH /api/flight-bookings/:id/seat | Member 4 | Seat selection. | Deferred (bonus) |
| HTL-26 | Optional (bonus) | POST /api/reviews/:id/reply | Member 5 | The hotel moderator replies to a review. | Deferred (bonus) |
| ITN-27 | Optional (bonus) | POST /api/itineraries/:id/bookings | Member 7 | Link booked flights and hotels to itinerary days, feeding the budget. | Deferred (bonus) |
| ITN-28 | Optional (bonus) | GET /api/itineraries/:id/pdf | Member 7 | Export or print the itinerary as PDF. | Deferred (bonus) |
| BLG-13 | Optional (bonus) | PATCH /api/posts/:id/itinerary | Member 8 | Attach an itinerary to a post. | Deferred (bonus) |
| BON-01 | Optional (bonus) | Not defined (for example GET /api/admin/analytics) | Member 2 (confirmed) | Admin analytics: bookings and revenue per provider over a selected period. | Deferred (bonus) |
| BON-02 | Optional (bonus) | Not defined (for example /api/favourites) | Members 5 and 7 (confirmed) | Save hotels and public itineraries to a favourites list and view it. | Deferred (bonus) |

## Owners for IDs the work plan doesn't cover (confirmed)

These Excel IDs aren't assigned in `docs/team-work-plan.pdf`. Each was given to the closest owner, and the Team Leader confirmed every assignment on 2026-10-30. The regenerated work plan will include them (assumptions.md, W-list).

| IDs | Owner | Reason |
|---|---|---|
| ACC-10, ACC-19 | Member 2 | Auth guards and cookie handling. The backend part is 401 responses and cookie-only tokens. |
| ACC-18, GEN-12 | Member 1 | The seed script (Phase 2). |
| FLT-02 | Member 3 (GET /api/airports) + Member 1 (seed) | Member 3 already owns GET /api/airports. Member 1 seeds the data. |
| FLT-30, GEN-06 | Member 3 | Flight status and local times belong to the flight catalog. Member 4 shows local times on bookings and e-tickets. |
| HTL-09 | Member 5 | Hotel policies (PUT /api/hotels/:id/policies). |
| ITN-25 | Member 5 | GET /api/itineraries/:id/hotels is already Member 5's endpoint (the work plan labels it "ITN-09"). |
| ITN-09 | Member 7 | In the Excel, ITN-09 is day/city grouping, which is Member 7's "What you build" item 2. It is not the hotel search. |
| HTL-17, GEN-11, PAY-04 | Member 6 (with Member 4) | The payment contract and booking states. |
| GEN-01 | Member 1 | The work plan's "In-app notifications (GEN, see Excel)". |
| GEN-02, GEN-05, GEN-13 | Member 1 (shared pipe, filter and pagination DTO) + every member | Foundation code that every endpoint uses. |
| GEN-03, GEN-04, GEN-14, GEN-15, GEN-16, GEN-17 | Milestone 2 (frontend), all members | UI-only requirements. |
| BON-01 | Member 2 (only if bonuses are enabled) | Admin views. |
| BON-02 | Members 5 and 7 (only if bonuses are enabled) | Hotels and itineraries. |
| GEN-01-B | Member 1 (only if bonuses are enabled) | The email side of NotificationsService. |

## References in the PDF or work plan that don't match the Excel

Since the 2026-11-03 PDF (assumptions.md A-04, A-57), one mismatch is left:

| Reference | Where | What the Excel has instead |
|---|---|---|
| ACC-11 on GET /api/users/me | PDF §8.1 | The Excel's ACC-11 is the ownership rule. Viewing your own profile has no separate ID; Swagger uses ACC-09 (with ACC-04 and ACC-19). |

Fixed by the 2026-11-03 update (kept as a record):

| Old reference | Where | Now |
|---|---|---|
| ACC-03 on POST /api/auth/register | PDF §8.1 | Removed: "ACC-01" only. ACC-03 isn't in the Excel. |
| BLG-11 on GET /api/posts and GET /api/tags/:tag/posts | PDF §8.9 | Removed: "BLG-02, BLG-09" and "BLG-08". BLG-11 isn't in the Excel. |
| ITN-09 on GET /api/itineraries/:id/hotels | PDF §8.8 | ITN-25. ITN-09 (day/city grouping) stays with Member 7. |
| ACC-11 on GET /api/auth/me | PDF §8.1 | ACC-04, ACC-19. |
| HTL-08 on PUT /api/hotels/:id/policies | PDF §8.5 | HTL-09, HTL-10. HTL-08 is the room-status view. |
| FLT-03, FLT-11 on GET /api/airports | PDF §8.3 | FLT-02. |
| NEW-01, NEW-02, NEW-04, NEW-05, NEW-07 | The Excel's Dependencies column | Real IDs: GEN-11, FLT-30, PAY-04, GEN-12, ACC-19 (A-03). |
| No endpoint for provider deactivation | PDF §8.2 | `PATCH /api/admin/providers/:type/:id/deactivate` and `/reactivate`, ACC-15 (A-19). |

The work plan already used the Excel IDs for all of these (work plan v2, W-07, W-08, W-20, W-21, W-31).
