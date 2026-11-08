# Flights module (Member 3: Mohamed Sayed)

Code: `backend/src/flights/`. Requirements: FLT-01 to FLT-05, FLT-08, FLT-09, FLT-22 (inventory side), FLT-30. Still to come: logo (FLT-01), GET /api/flights/:id (FLT-17), search (FLT-11, FLT-12, FLT-15), cancel flight (FLT-06), ITN-26.

## How it works
- **Airlines** (`airlines.*`): an admin creates an airline (name, unique code). Its assigned moderator edits name and code and sets the baggage policy (price per extra bag, max extra bags) and the cancellation policy (refund tiers by days before departure). Both policies are embedded in the Airline document because they are always read with it and bookings copy them.
- **Airports** (`airports.*`): read-only list from the seeded reference data, filterable by city and country, each with its IANA time zone.
- **Flights** (`flights.*`): a moderator creates flights for their own airline. Times are entered as local airport times and stored in UTC.
- **Cabins**: embedded in the Flight document, one per class (Economy, Premium Economy, Business, First), each at most once per flight.
- **Inventory** (`cabin-inventory.service.ts`): the only code that changes seat counters. Member 4 calls it for holds and confirmations.
- **Departed job** (`flight-status.job.ts`): every minute, Scheduled flights whose departure has passed become Departed.

## Key design decisions
1. **Cabins are embedded in the flight.** A seat hold is then one atomic `findOneAndUpdate` on one document, with the availability check in the filter and the change in `$inc`. No transaction is needed for a single hold.
2. **Four counters with an invariant:** `seatsTotal = seatsAvailable + seatsHeld + seatsBooked`. Every operation moves n seats from one counter to another, so the invariant always holds. The schema also validates it on full saves.
3. **Never read then write.** The condition `seatsAvailable >= n` is part of the update filter (`$elemMatch` on the cabin). If the update returns null, the condition failed. A follow-up read only picks the error message (404 or 409) and never changes seats.
4. **UTC storage, local display.** Departure and arrival are converted with the airport's IANA zone (luxon through `common/time.ts`), so daylight saving is handled by the library. `departureLocalDate` (the local date at the departure airport) is stored for search and for the duplicate-flight unique index.
5. **The airline comes from the moderator's assignment**, not from the request body, so a moderator cannot create flights for another airline.
6. **Airports lock on active bookings** (Pending Payment or Confirmed), recorded as A-300. Times stay editable and passengers with Confirmed bookings are notified.
7. **Status rules (FLT-30):** only Scheduled flights are editable, searchable or bookable.

## Likely TA questions
**Q1. How do you prevent overselling when many users book at once?**
Each hold is one atomic MongoDB update: the filter requires `seatsAvailable >= n` on the matching cabin and the update does `$inc` on available and held. MongoDB applies single-document updates one at a time, so two requests cannot both take the last seat. The test fires 20 parallel holds on a 5-seat cabin and exactly 5 succeed.

**Q2. Why not read the seat count, check it in code, then save?**
Two requests could both read 1 free seat and both save, which is a race condition. Putting the condition inside the update makes the check and the change one indivisible step.

**Q3. Why embed cabins instead of a separate collection?**
Cabins belong to one flight and are small and bounded (at most 4). Embedding allows atomic updates of cabin counters together with the flight status check, and avoids multi-document transactions for single holds.

**Q4. How do you handle time zones?**
Moderators enter local times for each airport. I convert them to UTC with the airport's IANA zone and store UTC. Responses return both UTC and local times. Search by date uses the stored local departure date at the departure airport. Arrival must be after departure when compared in UTC, so overnight and cross-zone flights work.

**Q5. What stops a moderator from editing another airline's flights?**
`@Roles(AIRLINE_MODERATOR)` checks the role, and `assertModeratorAssignment` checks that the moderator's assigned airline equals the flight's airline. These run on the server, so hiding buttons in the frontend is not what protects it.

**Q6. Can the seat count be lowered below the seats already sold?**
No. `changeCapacity` lowers `seatsTotal` and `seatsAvailable` together only if `seatsAvailable >= d`, so held and booked seats stay. It also keeps at least one seat (A-301). It answers 409 SEATS_BELOW_BOOKED.

**Q7. What happens when a flight time changes?**
The new local times are converted to UTC, the local departure date is recomputed, and passengers with Confirmed bookings get an in-app FLIGHT_SCHEDULE_CHANGED notification. Airports cannot change once the flight has an active booking. Existing prices are never touched, because bookings store their own copy.

**Q8. How does a flight become Departed?**
A scheduled job runs every minute and updates Scheduled flights whose departure time has passed in one conditional `updateMany`. It is safe to run twice, and Cancelled flights are never changed.