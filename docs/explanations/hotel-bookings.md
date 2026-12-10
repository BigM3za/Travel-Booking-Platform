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
- The reservation details (`GET /api/hotel-bookings/:id`) include the latest payment attempt and the latest refund (PAY-03), so the frontend can show the payment and refund status and retry a failed payment after a page reload. Only the id, status and amounts are projected: no Stripe ids, client secrets or card data. The Payment and Refund models are registered read-only in this module, because the payments module already imports this one.
- Every hotel-booking route has a Swagger response schema (`dto/hotel-booking-response.dto.ts`), so the frontend and the graders see the exact response shape.

## Questions a TA may ask

1. **How do you prevent two users from booking the same room-night?** The shared availability check, conditional room write and unique `{ roomId, date }` index reject stale or competing claims. Because all changes are in a transaction, a conflict rolls back every room, room-night and booking document.
2. **How are multi-room bookings made atomic?** The booking and all `HELD` room-night documents are created inside one MongoDB transaction.
3. **Why copy prices and policies into the booking?** The reservation must preserve what the guest agreed to even if the hotel later edits its prices or cancellation policy.
4. **When does a hold expire?** Ten minutes after creation. The scheduled expiry job and owner reads transition it to Expired and release its held room-nights.
5. **Does each room need an adult?** No. The reservation needs at least one adult overall and each room needs at least one guest; the room's maximum occupancy still applies.
6. **What does the hotel moderator reservation endpoint protect?** The role guard limits it to hotel moderators, and the moderator can access only the hotel assigned to their account. A moderator of another hotel, or an airline moderator, gets 403.
7. **How is the total calculated?** Each room's subtotal is nights × that room's price at hold time; the total is the sum. Later room price edits do not change it.
8. **How does a user cancel and see the refund first?** `POST /api/hotel-bookings/:id/cancel` with `confirm: false` returns the refund quote; the same call with `confirm: true` and the quoted amount and percent cancels (see payments.md and A-600).
9. **How do you prove the hold is safe under load?** A test fires 12 holds in parallel at 3 free rooms (4 users per room). Exactly 3 succeed, each on a different room, the other 9 get 409, and only 6 room-nights are held.

## Frontend: booking rooms (Milestone 2)

Member 5's hotel page sends the traveller to `/hotels/[id]/book?checkIn=…&checkOut=…&guests=N&roomIds=a,b` (A-507). The server page checks the dates and asks the backend which of those rooms are still free for the stay; rooms taken in the meantime are listed as gone. The form starts with the searched guests spread over the rooms (A-603). For each room the traveller sets the adults and adds children with their ages. The same rules as the backend show next to the field: at least one guest per room, no more than the room sleeps, ages 0 to 17, and at least one adult in the reservation. One `POST /api/hotel-bookings` then holds every room in one transaction, and the traveller lands on the shared checkout with the 10-minute countdown.

More questions a TA may ask, about the frontend:

10. **Can the browser change the price?** No. The hold request carries only the rooms, guests and dates; the server copies each room's price and computes the total.
11. **What if someone books the room while I'm filling the form?** The hold transaction fails with 409 and nothing is held; the page shows the backend's message. If it happened before the page loaded, the page already lists the room as gone.

## Frontend: my reservations (Milestone 2)

`/bookings/hotels` lists the traveller's reservations in four URL tabs: Upcoming, Past, Cancelled and Expired holds (A-604). Each card shows the status, dates, total and reference, with "Continue to payment" while a hold is still live. `/bookings/hotels/[id]` shows the rooms, the policy snapshot, the reservation status, the latest payment and the latest refund (PAY-03). On a Confirmed reservation, "Cancel reservation" previews the refund, shows it in a confirmation dialog, and confirms with the exact quoted amount and percent; if the quote changed in between, it previews again and asks again. Under the status, Member 5's `<BookingReview>` adds the review section (HTL-23): on a Completed stay the traveller rates it 1-5 with optional text and can then edit or delete the review; a Confirmed stay shows a note that reviews open after check-out.

More questions a TA may ask, about the frontend:

12. **Where does the traveller see the refund?** On the reservation details: the refund badge (pending, refunded or failed) comes from the booking's latest refund, and the cancellation card shows the percent and amount.
13. **Can the traveller cancel just one room?** No. HTL-21 cancels the reservation as a whole, so the dialog says all rooms are cancelled and released together.
14. **When can the traveller review the stay, and who decides?** My completion job moves a Confirmed reservation to Completed after the hotel-local check-out date (A-08). Only then does the details page show Member 5's review form. The page only chooses what to show; the backend still refuses a review of a stay that isn't Completed (409) or isn't the user's (404).

## Frontend: the hotel moderator's reservations (Milestone 2)

`/hotel/reservations` is inside Member 1's hotel moderator layout. The page takes the moderator's ONE hotel from their account (`requireModerator('HOTEL')`) and calls `GET /api/hotels/:id/reservations`, which checks the assignment again (403 for any other hotel). Each reservation shows the guest's name (added to the backend response for HTL-22, A-605), the reference, the dates and nights, each room with its adults and children's ages, the status and the total, ordered by check-in date and paginated.

More questions a TA may ask, about the frontend:

15. **Can a moderator see another hotel's reservations by changing the URL?** No. The URL has no hotel id; the page uses the hotel from the moderator's account, and the backend refuses any other hotel with 403.
16. **Why only the guest's name?** HTL-22 asks for the guest; the name identifies them at check-in. Their email and other account details stay private (A-605).

## Verification status

`test/e2e/hotel-bookings.e2e-spec.ts` covers atomic multi-room holds and rollback, concurrent holds and range removal, 12 parallel holds for 3 rooms (exactly 3 succeed), Swagger response schemas, payment and refund status on the details (PAY-03), the 10-minute hold length, overlap with Confirmed nights and with another unexpired hold, replacing an elapsed hold before the job runs, invalid and out-of-range dates, occupancy above the room maximum, child ages outside 0-17, duplicate and foreign rooms, totals from booking-time prices, owner access, grouping (Upcoming / Past / Cancelled, Expired hidden by default) and 10-per-page pagination, moderator scoping and pagination, expiry with inventory release, and the Confirmed to Completed transition after checkout. Typecheck passes and, with the HTL-18 concurrency PR merged, the suite passes 23/23 (2 December 2026).
