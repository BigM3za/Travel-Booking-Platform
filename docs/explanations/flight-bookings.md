# Flight bookings: rules and read endpoints

**Owner:** Mohamed Nasr, Member 4

This document explains the independent flight-booking rules currently implemented in
`backend/src/flight-bookings/`. The actual seat reservation and payment integrations are not included yet because they depend
on contracts owned by Members 3 and 6.

## Passenger types and age

Each passenger is declared as an adult, child, or infant. The declaration is checked against
the passenger's date of birth on the outbound flight's local departure date:

- **Adult:** age 12 or older.
- **Child:** age 2 through 11.
- **Infant:** younger than 2.

The booking must contain at least one adult. There cannot be more infants than adults. Adults
and children occupy seats; infants do not. The passenger counts must match the actual passenger
types, and a declared type that does not match the date of birth is rejected.

This age calculation is deliberately based on the outbound local date rather than the current
date. That makes a booking deterministic even if the request is made days before departure,
and it applies the same passenger type to both legs of a round trip.

## DTO validation

The DTOs validate the request shape before business logic runs:

- Hold requests validate the trip type, flight and cabin MongoDB IDs, passenger counts, and
  nested segments.
- Passenger details validate type, full name, ISO date of birth, document number, and optional
  extra-bag weights.
- Booking list queries reuse the shared pagination DTO and allow only the documented booking
  groups: Upcoming, Past, Cancelled, or explicitly requested Expired.

DTO validation catches malformed input. The rule helpers then check relationships that require
business logic, such as whether a passenger's declared type matches their age.

## Fare and baggage pricing

The server calculates prices; clients do not submit the final total. For every segment:

- Each adult and child pays the segment's cabin fare.
- Each infant pays 10% of that fare.
- Extra-bag fees are the number of extra bags multiplied by the airline's extra-bag price,
  charged once per booking rather than once per segment.
- All intermediate totals and the final total are rounded to cents with the shared `roundMoney`
  helper.
- The currency is USD, matching the platform-wide currency rule.

For example, with two segments priced at `$200` and `$250`, one adult, one child, and one
infant:

`adult: 200 + 250 = 450`

`child: 200 + 250 = 450`

`infant: 10% × (200 + 250) = 45`

`fare total = 450 + 450 + 45 = 945`

With one `$30` extra-bag fee, the booking total is `$975`.

The current `calculateFlightPricing` helper calculates baggage outside the per-segment fare
loop, so the same extra bag is not charged again for the return segment.

## Booking groups

The grouping helper follows A-36:

- **Upcoming:** an unexpired Pending Payment booking or a Confirmed booking whose first
  departure is still in the future.
- **Past:** a Completed booking or a Confirmed booking whose departure has already passed but
  has not yet been marked Completed by the scheduled job.
- **Cancelled:** a Cancelled booking.
- **Expired:** excluded from the default three groups. It can be requested explicitly with `status=EXPIRED`.

This keeps expired holds from appearing as upcoming trips while allowing the user to retrieve
them when needed.

## Refund tiers

For a user cancellation, the helper calculates whole days remaining using:

`floor((departure UTC - current UTC) / 24 hours)`

It selects the tier with the highest `daysBefore` value that is less than or equal to the
calculated days. If no tier applies, the refund is 0%. The refund amount is the booking total
multiplied by the selected percentage and rounded to cents.

For a round trip, the outbound segment's cancellation tier is used for the whole booking
(FLT-12). The cancel service must also reject cancellation after departure (FLT-26) before it
calls this helper. Provider cancellation is different: it produces a 100% refund. The helper
does not create a Refund document or call Stripe; those actions belong to the payment
integration.

## State transitions

The helper delegates the legal-transition decision to the shared `canTransition` function.
The allowed lifecycle is:

`PENDING_PAYMENT -> CONFIRMED -> COMPLETED`

There are also two terminal paths:

`PENDING_PAYMENT -> EXPIRED`

`CONFIRMED -> CANCELLED`

Any other transition raises a conflict error. This prevents, for example, an expired booking
from becoming confirmed or a completed booking from being cancelled.

## Owner list and detail endpoints

`GET /api/flight-bookings` is owner-scoped through `request.user.id`. It uses the shared
pagination fields and returns one page of summary items. Each item is assigned a computed
Upcoming, Past or Cancelled group by `groupFlightBooking()`. Expired bookings are excluded from
the default result and are available with `status=EXPIRED`, matching A-36 and A-61.

Pagination is global across the eligible owner bookings before group labels are attached (A-62).
The list projection contains the booking reference, status, segment flight snapshot, cabin,
passenger count, amount and first departure date, but does not return the full passenger array.

`GET /api/flight-bookings/:id` applies the owner ID in the database query. A booking owned by
another user is indistinguishable from a missing booking and returns the standard 404. The
owner-facing summary includes segments, passengers, extra bags, pricing, status, reference and
dates. Passenger document numbers and policy/payment internals are omitted under A-63.

Both routes use DTO validation, cookie-auth Swagger documentation, the shared error format, and
the in-memory replica-set e2e harness. The e2e test also verifies owner isolation, expired
filtering, malformed IDs and the documented Swagger operation summaries.

## What is not implemented in this slice

This work does not write `Flight.cabins` counters, reserve or release seats, confirm payment,
create refunds, or send notifications. Those operations must use the
Member 3 cabin-inventory adapter and Member 6 payment adapter once their code-level contracts
are available. No payment or inventory behavior is faked.

## Likely TA questions

### Why is an infant not included in the seat count?

The requirements define infants as under two, charge them 10% of the fare, and explicitly say
they occupy no seat. The seat count is therefore adults plus children only.

### Why is age measured on the outbound departure date?

That is the agreed A-21 interpretation. It prevents the passenger category from changing
between booking time and travel time and gives one category for both round-trip segments.

### How is a round-trip fare calculated?

The pricing helper applies every passenger to every segment. Adult and child fares are full
price on both legs, while the infant pays 10% on both legs. The result is rounded to cents.

### How are refund tiers selected?

The helper computes whole days before departure, filters tiers that are applicable, and chooses
the tier with the greatest threshold that is not greater than the remaining days. No matching
tier means a 0% refund.

### Why are prices recalculated instead of accepted from the request?

The server must be authoritative. Accepting a client-supplied total would allow a caller to
change the fare or baggage amount. The booking stores the calculated snapshot instead.

### Why are expired bookings not in the normal list groups?

An expired hold is not an upcoming trip and is not a user cancellation. A-36 therefore excludes
it from Upcoming, Past, and Cancelled by default, while allowing explicit retrieval.

### Why does the helper reject some state transitions?

GEN-11 defines a small state machine. Restricting transitions prevents inconsistent booking
states and protects later payment and inventory operations from acting on a terminal booking.

### Why does this slice not reserve seats or process payments?

Those operations are owned by other members' contracts. Direct cabin counter updates would
break the atomic inventory rule, and fake payment behavior would hide the missing integration.
