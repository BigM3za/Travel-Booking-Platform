# Contract: room availability model and the shared availability function

| | |
|---|---|
| **Status** | Draft by Member 1 (2026-10-30). To be confirmed by **Member 5 (owner)** with **Member 6** by Tue 3 Nov. |
| **Requirements** | HTL-04, HTL-05, HTL-06, HTL-08, HTL-11, HTL-15, HTL-16, HTL-18, HTL-21, A-02, A-24, A-25, A-45, A-48 |
| **Schemas** | `backend/src/hotels/schemas/room.schema.ts`, `room-night.schema.ts`, `backend/src/hotel-bookings/schemas/hotel-booking.schema.ts` |

## 1. Model
- **Calendar dates.** A stay is `[checkIn, checkOut)`: the nights from check-in up to the night before check-out. Dates are UTC midnight (`2026-12-24T00:00:00Z` = the night of 24 Dec). "Today" for a hotel is today's date in its city's time zone (A-02).
- **Bookable ranges** (`Room.availabilityRanges[]`, HTL-04) are half-open `[startDate, endDate)` and must not overlap. A room with no range is never bookable (A-24).
- **Occupied nights** live in `room_nights`. There is one document per room per night, with `kind`:
  - `HELD`: a PENDING_PAYMENT reservation (`bookingId`, `expiresAt`)
  - `BOOKED`: a CONFIRMED or COMPLETED reservation (`bookingId`)
  - `BLOCKED`: a moderator block (`blockId` groups one blocked range)
- **The guard:** a unique index on `{roomId, date}`. Any second claim on a night fails with a duplicate-key error (`code 11000`), whoever makes it.

A night is **free** for a room when all of these hold:
1. the room is active and its hotel is active (A-19)
2. the night is inside one of the room's availability ranges
3. there's no RoomNight for it, or only a `HELD` one whose `expiresAt <= now`

## 2. The shared function (Member 5 implements, Member 6 calls)
```ts
// hotels/availability.service.ts (exported by HotelsModule)
findFreeRooms(
  hotelId: Types.ObjectId,
  checkIn: Date,
  checkOut: Date,
  opts?: { session?: ClientSession; now?: Date },
): Promise<RoomDocument[]>;
```
Sketch:
1. Load the active rooms of the hotel.
2. Keep the rooms whose ranges cover every night.
3. Find the rooms that are taken:
   ```ts
   RoomNight.distinct('roomId', {
     hotelId,
     date: { $gte: checkIn, $lt: checkOut },
     $or: [{ kind: { $ne: RoomNightKind.HELD } }, { expiresAt: { $gt: now } }],
   })
   ```
4. Return the remaining rooms.

Uses:
- **Search (HTL-11):** a hotel qualifies if, among its free rooms, the N largest `maxOccupancy` values add up to at least the guest count (A-26).
- **Available rooms (HTL-15)** and **itinerary hotels (ITN-25):** both use the same function.

The function is a **read**, used for display and pre-checks. It is **not** the concurrency guard; the unique index is.

## 3. Writes

### Hold a reservation (HTL-16, HTL-18), Member 6
All in **one transaction**:
```ts
await session.withTransaction(async () => {
  // 1. Free up expired holds on these rooms and nights.
  //    Their bookings are set to EXPIRED by the job or the access check.
  await RoomNight.deleteMany(
    { roomId: { $in: roomIds }, date: { $gte: checkIn, $lt: checkOut }, kind: 'HELD', expiresAt: { $lte: now } },
    { session },
  );
  // 2. Check each room is active and its ranges cover the stay (findFreeRooms with the session),
  //    and check guests against occupancy. If not, throw 409.
  // 3. Create the PENDING_PAYMENT reservation (expiresAt = now + 10 min).
  await HotelBooking.create([reservation], { session });
  // 4. Claim every night of every room. A duplicate key means a night is taken: the whole
  //    transaction (reservation and all nights) rolls back.
  await RoomNight.insertMany(nights /* kind: HELD, bookingId, expiresAt */, { session, ordered: true });
});
// Catch error code 11000 (or a TransientTransactionError that keeps failing) and return 409:
// "One or more rooms are no longer available for these dates".
```
**Proven by test:** two parallel two-room reservations of the same rooms and nights give exactly one success, and the loser leaves nothing behind (`backend/test/schemas/data-model.spec.ts`). Member 6's e2e tests repeat this through the API.

### Confirm (HTL-17), in the payment transaction
```ts
RoomNight.updateMany({ bookingId, kind: 'HELD' }, { $set: { kind: 'BOOKED' }, $unset: { expiresAt: 1 } }, { session })
```

### Release on expiry or cancellation (HTL-18, HTL-21)
`RoomNight.deleteMany({ bookingId }, { session })`. This is idempotent, so running it twice is safe. Run it in the same transaction as the booking's conditional status change (PENDING_PAYMENT → EXPIRED, or CONFIRMED → CANCELLED).

### Block a range (HTL-06), Member 5
- In a transaction, delete expired HELD nights in the range, then `insertMany` BLOCKED nights with a new `blockId`.
- A duplicate key means the range overlaps a Confirmed or Pending Payment reservation (or another block): return 409.
- **Unblock:** `deleteMany({ blockId })`.

### Edit or remove availability ranges (HTL-05)
Refuse (409) if a removed or shrunk part of a range contains a BOOKED night or an unexpired HELD night.

### Deactivate a room (HTL-06)
Refuse (409) if the room has any BOOKED night, or unexpired HELD night, from today onwards. Otherwise set `isActive: false`.

### Delete a room (HTL-06, A-25)
Allowed only if `HotelBooking.exists({ 'rooms.roomId': roomId })` is false, meaning the room was never part of any reservation in any state. Otherwise return 409 and suggest deactivating instead.

## 4. Room status view (HTL-08, A-48)
For each room and each night in the requested range:

| Night | Status | Extra fields |
|---|---|---|
| BOOKED RoomNight | `BOOKED` | the reservation's `reference` |
| Unexpired HELD RoomNight | `BOOKED` | `status: PENDING_PAYMENT` and the reservation `_id` (no reference exists yet) |
| BLOCKED RoomNight | `BLOCKED` | `reason: BLOCKED_RANGE` |
| Outside every availability range | `BLOCKED` | `reason: NOT_OPEN` |
| Anything else | `AVAILABLE` | |

## 5. Expiry
- A scheduled job (every minute) finds `hotel_bookings` with `status: PENDING_PAYMENT, expiresAt <= now`.
- For each one, in a transaction, it runs the conditional EXPIRED transition, then `deleteMany({ bookingId })` on room_nights. Member 6 also cancels the PaymentIntent (PAY-01).
- Any request that uses the hold checks `expiresAt` first.

## 6. To confirm
- [ ] Member 5: `findFreeRooms` signature, the half-open range convention, and the HTL-08 status mapping
- [ ] Member 6: the transaction steps for hold, confirm and release, and the 409 error codes
