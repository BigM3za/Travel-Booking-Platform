# Flights module (Member 3: Mohamed Sayed)

Code: `backend/src/flights/`. Requirements: FLT-01 to FLT-06, FLT-08, FLT-09, FLT-11, FLT-12 (a, c), FLT-15, FLT-17, FLT-22 (inventory side), FLT-30, GEN-06, GEN-08 (airline logo). Still to come: itinerary flights (ITN-26).

## How it works
- **Airlines** (`airlines.*`, `airline-logo.service.ts`): an admin creates an airline (name, unique code). Its assigned moderator edits name and code, uploads one logo, and sets the baggage policy (price per extra bag, max extra bags) and the cancellation policy (refund tiers by days before departure). Both policies are embedded in the Airline document because they are always read with it and bookings copy them. A new logo replaces the old one and the old file is deleted (A-306).
- **Airports** (`airports.*`): read-only list from the seeded reference data, filterable by city and country, each with its IANA time zone.
- **Flights** (`flights.*`): a moderator creates and edits flights for their own airline. Times are entered as local airport times and stored in UTC.
- **Cabins**: embedded in the Flight document, one per class (Economy, Premium Economy, Business, First), each at most once per flight.
- **Inventory** (`cabin-inventory.service.ts`): the only code that changes seat counters. Member 4 calls it for holds and confirmations.
- **Details** (`flight-details.service.ts`): `GET /api/flights/:id` is public. It returns the airline, UTC and local times, duration, cabins with seats remaining and baggage, and the airline policies. Cancelled and Departed flights are shown with `bookable: false` (A-305).
- **Search** (`flight-search.service.ts`): `GET /api/flights/search` is public. It finds Scheduled flights of active airlines on a route and local departure date that have a cabin with enough seats, applies the cabin and inclusive price filters, sorts, and paginates. With `returnDate` it returns two lists, `outbound` and `return` (A-307, A-308).
- **Departed job** (`flight-status.job.ts`): every minute, Scheduled flights whose departure has passed become Departed.

## Key design decisions
1. **Cabins are embedded in the flight.** A seat hold is then one atomic `findOneAndUpdate` on one document, with the availability check in the filter and the change in `$inc`. No transaction is needed for a single hold.
2. **Four counters with an invariant:** `seatsTotal = seatsAvailable + seatsHeld + seatsBooked`. Every operation moves n seats from one counter to another, so the invariant always holds.
3. **Never read then write.** The condition `seatsAvailable >= n` is part of the update filter. If the update returns null, the condition failed. A follow-up read only picks the error message (404 or 409) and never changes seats.
4. **UTC storage, local display.** Times are converted with the airport's IANA zone (luxon through `common/time.ts`). `departureLocalDate`, the local date at the departure airport, is stored so search by date is an indexed equality lookup and the duplicate-flight index works.
5. **The airline comes from the moderator's assignment**, not from the request body.
6. **Airports lock on active bookings** (Pending Payment or Confirmed), recorded as A-300.
7. **Search shows the whole-party price.** Seats needed are adults + children (infants take no seat). A cabin's total is `(adults + children) x price + infants x roundMoney(10% of price)`, rounded to cents, the same way Member 4's booking rounds, so the price a traveler sees equals the price charged. The price filter and the price sort use this total, so search sorts and paginates in memory (the price is computed, not stored).
8. **A round trip is two lists.** The traveler picks one outbound and one return flight, and Member 4 books both as one booking with two segments. A leg with no flights is an empty list, not an error.
9. **Search follows the shared list rules:** `ListQueryDto` (page, limit max 50), `sort=price|duration|departure` with a `-` prefix for descending, and 400 `INVALID_SORT` for anything else. There is no passenger maximum.
10. **One logo per airline, replaced on upload** (A-306). A rejected upload keeps the old logo.

## Likely TA questions
**Q1. How do you prevent overselling, and why not read the count, check it in code, then save?**
Each hold is one atomic MongoDB update: the filter requires `seatsAvailable >= n` on the matching cabin and the update does `$inc` on available and held. MongoDB applies single-document updates one at a time, so two requests cannot both take the last seat. If we read first and wrote later, two requests could both read 1 free seat and both save. The test fires 20 parallel holds on a 5-seat cabin and exactly 5 succeed.

**Q2. Why embed cabins instead of a separate collection?**
Cabins belong to one flight and are small and bounded (at most 4). Embedding allows atomic updates of cabin counters together with the flight status check, and avoids multi-document transactions for single holds.

**Q3. How do you handle time zones?**
Moderators enter local times for each airport. I convert them to UTC with the airport's IANA zone and store UTC. Responses return both UTC and local times. Search by date uses the stored local departure date at the departure airport, so a flight leaving at 01:30 Cairo time is found on its Cairo date even though its UTC date is the day before. Arrival must be after departure when compared in UTC, so overnight and cross-zone flights work.

**Q4. What stops a moderator from editing another airline's flights?**
`@Roles(AIRLINE_MODERATOR)` checks the role, and `assertModeratorAssignment` checks that the moderator's assigned airline equals the flight's airline. These run on the server, so hiding buttons in the frontend is not what protects it.

**Q5. What if the seat count is lowered or the flight time changes?**
`changeCapacity` lowers `seatsTotal` and `seatsAvailable` together only if `seatsAvailable >= d`, so held and booked seats stay, and a cabin keeps at least one seat (A-301); otherwise 409 SEATS_BELOW_BOOKED. On a time change the local departure date is recomputed and passengers with Confirmed bookings get a FLIGHT_SCHEDULE_CHANGED notification. Airports cannot change once the flight has an active booking, and existing prices are never touched because bookings store their own copy.

**Q6. How does search decide which flights to show?**
It returns only SCHEDULED flights of active airlines that depart in the future on the requested local date and route, with at least one cabin that has `seatsAvailable >= adults + children`. Cancelled, Departed, full and deactivated-airline flights never appear. If nothing matches, the answer is 200 with an empty list, not an error.

**Q7. Why does the search price equal the booking price, and how are infants priced?**
Both use the same rule: each infant pays `roundMoney(10% of the fare)` and takes no seat, then the sum is rounded to cents (A-42). Example: fare 33.33 with 2 adults and 2 infants is 66.66 + 2 x 3.33 = 73.32. Rounding the whole party once would give 73.33, which would not match what is charged.

**Q8. How does a round-trip search work?**
With `returnDate`, search runs the same query for the outbound route on the departure date and for the reverse route on the return date, and answers `{ tripType, outbound, return }`. The traveler picks one flight from each list and Member 4 creates one booking with two segments. A return date before the departure date is a 400. With the same date for both, the lists are independent, so a return flight that leaves before the outbound lands can appear (A-307).
## Cancel flight (FLT-06)

POST /api/flights/:id/cancel lets the moderator of the flight's own airline cancel a Scheduled flight.

What happens, in one database transaction:
1. The flight becomes CANCELLED. The update only matches a flight that is still SCHEDULED, so two requests cannot both win.
2. Member 4's cancelBookingsForFlight expires the Pending Payment bookings and releases their seats, then cancels the Confirmed bookings with a 100% refund, returns their seats, and creates the refund records through Member 6.
3. Every affected passenger gets a FLIGHT_CANCELLED notification.
4. A FLIGHT_CANCELLED audit entry is written.

If any step fails, everything is rolled back. After the commit, the refunds are sent to Stripe. If Stripe fails, the cancellation stays and the refund stays PENDING.

Likely question: what if someone pays during the cancellation? The booking write conflicts with the transaction, MongoDB retries it, and the retry sees the booking as Confirmed, so it is cancelled and refunded. A payment that arrives after the commit finds an expired booking and Member 6 refunds it (A-309).

Why FlightCancellationService is a separate file: it needs Member 4's service, but FlightBookingsModule already imports FlightsModule. It looks the service up when needed (ModuleRef) so the two modules do not import each other.

## Itinerary flights (ITN-26)
`GET /api/itineraries/:id/flights` finds flights from an airport the traveller picks (`from`) to the city of day 1 of their itinerary. It does not repeat the search logic. It calls the same `FlightSearchService.search` as the public flight search, once for each airport in that city, and returns one result per airport.

- **Dates:** the outbound date is the itinerary start date. For a round trip the return date is the date of the last day (start date + days - 1). The traveller can override both.
- **One way or round trip:** the default is one way. `tripType=ROUND_TRIP` or a `returnDate` makes it a round trip (A-313).
- **Access:** only the owner can use it. Someone else's itinerary is 404, like the hotel search for itineraries (ITN-25). Member 7's code is only read (the date helpers and the itinerary model), never changed.
- **Edge cases:** no days, no airport in the city, or the origin being the only airport in the city give a clear 400 (A-312). An airport equal to the origin is skipped.
- **Limit:** `page` and `limit` apply inside each airport's list, not across all airports.

## Frontend (Milestone 2, Member 3)

Code: `frontend/app/flights/`, `frontend/app/airline/`, `frontend/app/admin/airlines/`, `frontend/components/flights/` and `frontend/components/airline/`. Rendering choices, one row per page, are in `docs/frontend/rendering.md`.

### Pages
- **Search** (`/flights`, `/flights/[id]`): server-rendered. All search state is in the URL. A round trip is two steps: the traveller picks the outbound flight (`?outboundId=&outboundCabin=`), then the return list. "Book" opens Member 4's `/flights/{id}/book` with the cabin class, the traveller counts and, for a round trip, `returnFlightId` and `returnCabinId`. `FlightSearchForm` and `FlightResults` are exported for Member 7's itinerary page (ITN-26).
- **Airline home** (`/airline`): where login sends an airline moderator, and the fix for the 404 after login. Links to the profile, the policies and the flights.
- **Profile** (`/airline/profile`): name, code and the logo (JPG or PNG, 5 MB, one logo: a new upload replaces the old one).
- **Policies** (`/airline/policies`): the extra-bag price and maximum, and the refund tiers. Saving replaces the whole policy, as the PUT endpoints do.
- **My flights** (`/airline/flights`): every flight of the airline in any status, with times in each airport's zone, seats left per cabin, a status tab, a flight-number search and a link to Member 4's bookings page.
- **New flight** and **manage flight** (`/airline/flights/new`, `/airline/flights/[id]`): create, edit airports and times, add and edit cabins, cancel.
- **Airlines** (`/admin/airlines`): the administrator creates an airline, searches, filters by active or inactive and (de)activates one with a confirmation, using Member 2's provider action.

### Decisions
1. **The airline comes from the account.** Moderator pages call `requireModerator('AIRLINE')` and use its `providerId`; no page takes an airline id from the URL. The backend checks the assignment again on every call.
2. **Times are typed in the airport's local time.** The forms send `YYYY-MM-DDTHH:mm` exactly as typed and the backend converts it to UTC with the airport's zone (A-315). Times are shown with `LocalTime`, always in the airport's zone.
3. **Only changed fields are sent** when editing a flight or a cabin, because the backend answers `NOTHING_TO_UPDATE` to an empty body and `AIRPORTS_LOCKED` when unchanged airports are sent for a flight with bookings (A-316).
4. **Every form shows the backend's errors.** `useApiForm` puts a field error next to its field and any other error (a duplicate flight number, `SEATS_BELOW_BOOKED`, `AIRPORTS_LOCKED`) at the top of the form. The browser checks mirror the backend DTOs but never add a rule it does not have.
5. **Cancelling a flight always asks first** (`ConfirmButton`). If the backend refuses, the message stays inside the dialog.
6. **Lists keep their state in the URL** (status, search, page), so they are shareable and work without JavaScript. An empty page tells apart "no flights at all", "no flight matches" and "page past the end" (A-317).

### Likely TA questions
**Q9. An airline moderator logs in and the app has to show them their airline. How do you know which one?**
The server page calls `requireModerator('AIRLINE')`, which reads the account (`GET /api/auth/me`) and returns the one airline assigned to it. The URL never carries an airline id for moderators, so there is nothing to tamper with. Even if someone calls the API by hand, the backend compares the flight's airline with the account's airline and answers 403.

**Q10. Why do you type local times and not convert in the browser?**
FLT-03 says times are entered in each airport's local time. The browser does not know the airport's IANA zone and its own zone may differ, so the form sends the wall-clock text and the backend converts it. On the edit page the backend's `local` strings fill the form, so what the moderator saw is what they edit.

**Q11. Why does the edit form send only the fields that changed?**
An empty PATCH is rejected and an unchanged airport on a flight that already has bookings would be rejected as locked. Comparing the form with the saved values and sending the difference avoids both, and tells the moderator "Nothing changed" instead of calling the API.

**Q12. What happens when a moderator cancels a flight?**
The page asks for confirmation. On confirm it calls `POST /api/flights/:id/cancel`, where the backend does everything in one transaction (unpaid bookings expire, confirmed ones are cancelled with a full refund, passengers are notified). The page shows how many bookings were cancelled and expired, and refreshes. A flight that is not Scheduled shows no edit or cancel controls.

**Q13. Why SSR for the moderator pages and not static or ISR?**
They show private data that changes with every booking and edit, so they are read with the moderator's cookies on every request and never cached. A cached copy could show another moderator's seats or an old price.
