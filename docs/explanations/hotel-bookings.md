# Hotel bookings (Member 6)

## How the module works

`POST /api/hotel-bookings` validates the stay dates, active hotel and rooms, room occupancy, and the hotel's bookable ranges. It snapshots the room names, types, occupancies, USD prices and hotel policies. A MongoDB transaction creates one Pending Payment booking and claims every requested room-night as `HELD`. The unique `{ roomId, date }` index on `room_nights` is the final concurrency guard: if any room-night is already claimed, the whole transaction rolls back.

The pending booking expires after the shared ten-minute hold period. A scheduled job and owner reads expire stale holds and delete their held room-night claims. A second scheduled job moves confirmed stays to Completed after the hotel's local checkout date. Owner list/detail routes hide bookings from other users. The hotel moderator reservation route checks the moderator's hotel assignment before returning guest and stay details.

Payment confirmation is handled by the payments module after it verifies a Stripe webhook. It changes the booking to Confirmed, moves all held room-nights to Booked, creates a reference, and sends a confirmation notification in the same transaction. Cancellation is handled by the payments module: it checks that the owner cancels before check-in, calculates a refund from the policy snapshot, changes the whole reservation to Cancelled, removes its booked room-nights, and requests a Stripe refund when the amount is positive.

## Design decisions

- Stay dates use UTC-midnight calendar dates and the half-open range `[checkIn, checkOut)`, so checkout day is not an occupied night.
- Room prices and hotel policies are copied onto the reservation so later provider edits cannot change the user's booking or refund terms.
- Every requested room is held in a single transaction. Partial multi-room reservations are never left behind.
- Expired holds are released by deleting `HELD` room-night records; a TTL deletion alone would not restore inventory safely.
- Booking ownership is enforced in database filters, so another user's booking looks like a missing booking.
- Hotel local time comes from the city's IANA timezone for check-in and checkout decisions.

## Questions a TA may ask

1. **How do you prevent two users from booking the same room-night?** The unique `{ roomId, date }` index rejects the second insert. Because all claims are in a transaction, a conflict rolls back every room and the booking document.
2. **How are multi-room bookings made atomic?** The booking and all `HELD` room-night documents are created inside one MongoDB transaction.
3. **Why copy prices and policies into the booking?** The reservation must preserve what the guest agreed to even if the hotel later edits its prices or cancellation policy.
4. **When does a hold expire?** Ten minutes after creation. The scheduled expiry job and owner reads transition it to Expired and release its held room-nights.
5. **What happens after payment succeeds?** A signature-verified webhook transitions the booking to Confirmed, moves each held room-night to Booked, assigns a reference and sends a notification.
6. **How is a hotel cancellation refund calculated?** The service uses the hotel-local days before check-in and the highest matching tier copied onto the reservation. If no tier matches, the refund is zero.
7. **Can one guest cancel only one room from a multi-room reservation?** No. The booking is cancelled as one unit and all its booked nights are released together.

## Verification status

The Member 6 changes typecheck. The full 282-test run reported by the user was completed before the newest booking lifecycle and payment additions. E2E and concurrency tests for this module still need to be added and run.
