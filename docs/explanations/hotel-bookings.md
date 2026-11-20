# Hotel bookings (Member 6)

## How the module works

`POST /api/hotel-bookings` validates the stay dates, active hotel and rooms, room occupancy, and the hotel's bookable ranges. Inside the transaction it uses the shared `findFreeRooms` rule, then conditionally writes each room with its active status, stay range and version. That room write conflicts with concurrent availability edits or deactivation. It snapshots the room names, types, occupancies, USD prices and hotel policies. A MongoDB transaction creates one Pending Payment booking and claims every requested room-night as `HELD`. The unique `{ roomId, date }` index on `room_nights` remains the final concurrency guard: if any room-night is already claimed, the whole transaction rolls back.

The pending booking expires after the shared ten-minute hold period. A scheduled job and owner reads expire stale holds and delete their held room-night claims. A second scheduled job moves confirmed stays to Completed after the hotel's local checkout date. Owner list/detail routes hide bookings from other users. The hotel moderator reservation route checks the moderator's hotel assignment before returning reservation and stay fields.

## Design decisions

- Stay dates use UTC-midnight calendar dates and the half-open range `[checkIn, checkOut)`, so checkout day is not an occupied night.
- Room prices and hotel policies are copied onto the reservation so later provider edits cannot change the user's booking or refund terms.
- Every requested room is held in a single transaction. Partial multi-room reservations are never left behind.
- The shared availability pre-check and conditional room-version write make a hold contend with a moderator's range edit. The room-night unique index still arbitrates competing holds and blocks.
- Expired holds are released by deleting `HELD` room-night records; a TTL deletion alone would not restore inventory safely.
- Booking ownership is enforced in database filters, so another user's booking looks like a missing booking.
- Hotel local time comes from the city's IANA timezone for check-in and checkout decisions.

## Questions a TA may ask

1. **How do you prevent two users from booking the same room-night?** The shared availability check, conditional room write and unique `{ roomId, date }` index reject stale or competing claims. Because all changes are in a transaction, a conflict rolls back every room, room-night and booking document.
2. **How are multi-room bookings made atomic?** The booking and all `HELD` room-night documents are created inside one MongoDB transaction.
3. **Why copy prices and policies into the booking?** The reservation must preserve what the guest agreed to even if the hotel later edits its prices or cancellation policy.
4. **When does a hold expire?** Ten minutes after creation. The scheduled expiry job and owner reads transition it to Expired and release its held room-nights.
5. **Does each room need an adult?** No. The reservation needs at least one adult overall and each room needs at least one guest; the room's maximum occupancy still applies.
6. **What does the hotel moderator reservation endpoint protect?** The role guard limits it to hotel moderators, and the moderator can access only the hotel assigned to their account.

## Verification status

The Member 6 hotel-booking e2e tests cover atomic multi-room holds, rollback on conflicts, concurrent holds and range removal, owner access, moderator access, occupancy rules, and expiry with inventory release. The backend typecheck and build pass; the full suite had one transient Accounts Swagger `ECONNRESET` (39/40 suites, 549/550 tests), and the isolated Accounts suite passed 26/26.
