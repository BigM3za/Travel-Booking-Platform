# Contract: cabin inventory and seat decrements

| | |
|---|---|
| **Status** | Draft by Member 1 (2026-10-30). To be confirmed by **Member 3 (owner)** with **Member 4** by Tue 3 Nov. |
| **Requirements** | FLT-04, FLT-05, FLT-06, FLT-12, FLT-22, FLT-23, FLT-26, FLT-29, GEN-11 |
| **Schema** | `backend/src/flights/schemas/flight.schema.ts` (Flight, Cabin) |

## 1. Fields (owned by Member 3)
Each flight embeds `cabins[]`. A cabin has:

| Field | Meaning |
|---|---|
| `_id` | `:cabinId` |
| `cabinClass` | ECONOMY, PREMIUM_ECONOMY, BUSINESS or FIRST (at most once per flight) |
| `seatsTotal` | capacity set by the moderator (integer ≥ 1) |
| `seatsAvailable` | free to hold now |
| `seatsHeld` | in PENDING_PAYMENT bookings |
| `seatsBooked` | in CONFIRMED or COMPLETED bookings |
| `price`, `freeBags`, `maxBagKg` | fare per adult or child, and the free baggage allowance |

**Invariant, always:** `seatsTotal = seatsAvailable + seatsHeld + seatsBooked`.

- "Seats remaining" for FLT-11, FLT-17 and FLT-29 is `seatsAvailable` (total − booked − held).
- A booking takes `n = adults + children` seats in each of its segments. Infants take none (FLT-12).

## 2. Rules
1. **Never read the counters and then write them in a separate step.** Every change is one `findOneAndUpdate` (or `updateOne`) whose filter contains the availability condition and whose update is an `$inc`. A `null` result means the condition failed.
2. Only the operations below change the counters. Member 3 implements them in a `CabinInventoryService` exported by the flights module. Member 4 calls it and never writes `cabins.*` directly.
3. Every method accepts an optional `ClientSession`, so the caller can include it in a transaction with the booking write.
4. Each operation keeps the invariant, because every `$inc` moves `n` seats from one counter to another.
5. In Mongoose 9, use `{ returnDocument: 'after' }` (the old `{ new: true }` is deprecated).

## 3. Operations

### hold(flightId, cabinId, n, session?) (FLT-22)
```ts
const flight = await this.flightModel.findOneAndUpdate(
  {
    _id: flightId,
    status: FlightStatus.SCHEDULED,
    departureAt: { $gt: new Date() },                       // FLT-30: not departed
    cabins: { $elemMatch: { _id: cabinId, seatsAvailable: { $gte: n } } },
  },
  { $inc: { 'cabins.$.seatsAvailable': -n, 'cabins.$.seatsHeld': n } },
  { returnDocument: 'after', session },
);

if (!flight) {
  // The atomic update already failed. This extra read only chooses the error message.
  const current = await this.flightModel
    .findById(flightId)
    .session(session ?? null)
    .lean();
  if (!current) throw new NotFoundException('Flight not found');                    // 404
  if (!current.cabins.some((c) => String(c._id) === String(cabinId)))
    throw new NotFoundException('Cabin not found');                                 // 404
  if (current.status !== FlightStatus.SCHEDULED || current.departureAt <= new Date())
    throw new ConflictException('Flight is not bookable');                          // 409
  throw new ConflictException('Not enough seats available');                        // 409
}
```
- `$elemMatch` makes the positional `$` point at the matched cabin, so the condition and the decrement apply to the same cabin atomically.
- The extra read after a `null` result never changes any seats. It only decides between 404 and the two 409 messages, so it cannot cause an oversell.
- Member 4 checks that the airline is active (A-19) before calling `hold`.
- **Proven by test:** 20 parallel holds of 1 seat on a 5-seat cabin give exactly 5 successes (`backend/test/schemas/data-model.spec.ts`). Member 4's own e2e test repeats this through the API.

### Round trip (FLT-12(a))
Hold both legs **and** insert the booking in one transaction:
```ts
await session.withTransaction(async () => {
  await inventory.hold(outFlightId, outCabinId, n, session);   // throws 409 if not enough
  await inventory.hold(retFlightId, retCabinId, n, session);   // a throw here rolls back the outbound hold too
  await bookingModel.create([booking], { session });
});
```
For one-way trips, also put `hold` and the booking insert in one transaction, so a crash between them can't leak held seats.

### confirm(flightId, cabinId, n, session) (FLT-23)
Called from the payment flow (booking-states.md), in the same transaction that sets the booking to CONFIRMED:
```ts
{ _id: flightId, cabins: { $elemMatch: { _id: cabinId, seatsHeld: { $gte: n } } } }
{ $inc: { 'cabins.$.seatsHeld': -n, 'cabins.$.seatsBooked': n } }
```

### release(flightId, cabinId, n, session) (hold expired, FLT-22)
```ts
{ _id: flightId, cabins: { $elemMatch: { _id: cabinId, seatsHeld: { $gte: n } } } }
{ $inc: { 'cabins.$.seatsHeld': -n, 'cabins.$.seatsAvailable': n } }
```
**Do it only if the booking's own transition succeeded.** First run `findOneAndUpdate({_id, status: PENDING_PAYMENT}, {$set: {status: EXPIRED}})`. If that returns `null`, another caller (the job or the access check) already expired it, and releasing again would double-count.

### cancelBooked(flightId, cabinId, n, session) (FLT-26, FLT-06)
After the booking moves CONFIRMED → CANCELLED (conditional update):
```ts
{ _id: flightId, cabins: { $elemMatch: { _id: cabinId, seatsBooked: { $gte: n } } } }
{ $inc: { 'cabins.$.seatsBooked': -n, 'cabins.$.seatsAvailable': n } }
```

### changeCapacity(flightId, cabinId, delta) (FLT-05)
- **Increase** (`delta > 0`):
  filter `{ _id: flightId, status: SCHEDULED, cabins: { $elemMatch: { _id: cabinId } } }`,
  update `{ $inc: { 'cabins.$.seatsTotal': delta, 'cabins.$.seatsAvailable': delta } }`.
- **Decrease** (`delta < 0`, so `d = -delta`):
  filter `{ _id: flightId, status: SCHEDULED, cabins: { $elemMatch: { _id: cabinId, seatsAvailable: { $gte: d }, seatsTotal: { $gt: d } } } }`,
  update `{ $inc: { 'cabins.$.seatsTotal': -d, 'cabins.$.seatsAvailable': -d } }`.
  `null` means 409, "can't go below seats already booked or held, and a cabin keeps at least 1 seat".

### Price and baggage edits (FLT-05)
`$set` on `cabins.$.price`, `freeBags` or `maxBagKg`. Existing bookings are unaffected, because they store `unitFare` and the baggage values in their segments.

## 4. Expiry of holds
- A scheduled job (`@nestjs/schedule`, every minute) finds `flight_bookings` with `status: PENDING_PAYMENT, expiresAt <= now`.
- For each one, in a transaction, it runs the conditional EXPIRED transition, then `release` for every segment. It also asks Member 6 to cancel the PaymentIntent.
- **Check on access:** any request that uses a hold (adding details, accepting policies, paying) first checks `expiresAt`. If it has passed, the request performs the same expiry and returns 409 "hold expired".

## 5. Flight cancellation (FLT-06, A-09), Member 3 with Members 4 and 6
1. Set the flight to CANCELLED (`status: SCHEDULED` in the filter).
2. Expire each PENDING_PAYMENT booking (reason FLIGHT_CANCELLED) and release its seats.
3. Cancel each CONFIRMED booking with a 100% refund (Member 6), and run `cancelBooked`.
4. Notify the passengers and write an audit entry.

## 6. To confirm
- [x ] Member 3: field names and `CabinInventoryService` method names
- [ ] Member 4: transaction boundaries for one-way and round trips, and the expiry job owner (proposed: Member 4)
