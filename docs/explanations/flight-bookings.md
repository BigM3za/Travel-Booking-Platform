# Flight bookings: rules and read endpoints

**Owner:** Mohamed Nasr, Member 4

This document explains the flight-booking rules implemented in
`backend/src/flight-bookings/`. Seat reservation uses Member 3's atomic
`CabinInventoryService`. Member 6's verified payment webhook confirms bookings and exposes
the refund hooks used by Member 4's cancellation flow.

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
- The currency is EGP (A-67), matching the platform-wide currency rule.

For example, with two segments priced at `$200` and `$250`, one adult, one child, and one
infant:

`adult: 200 + 250 = 450`

`child: 200 + 250 = 450`

`infant: 10% × (200 + 250) = 45`

`fare total = 450 + 450 + 45 = 945`

With one `$30` extra-bag fee, the booking total is `$975`.

The current `calculateFlightPricing` helper calculates baggage outside the per-segment fare
loop, so the same extra bag is not charged again for the return segment.

## Seat holds and preliminary pricing

`POST /api/flight-bookings/hold` is owner-only and accepts the trip type, one or
two flight/cabin selections, and passenger counts. A one-way request has one
outbound segment; a round trip has outbound then return. The service reads the
flight and airline snapshots, requires an active airline and a future Scheduled
flight, and never writes `Flight.cabins` directly.

The service starts one MongoDB transaction for every hold. It calls
`CabinInventoryService.hold(flightId, cabinId, adults + children, session)` for
each segment and creates the `PENDING_PAYMENT` booking with the same session.
Therefore a failed return-leg hold aborts the outbound hold and the booking
insert as one operation. Transient transaction conflicts are retried in a
bounded whole-transaction retry; inventory conflicts remain `409
NOT_ENOUGH_SEATS`.

The stored price is preliminary because passenger details and baggage arrive at
the later FLT-19 details step. Hold-time pricing uses the passenger counts and
zero extra bags, stores EGP and `baggageTotal: 0`, and is recomputed from the
real passengers and bags later. `expiresAt` is `now + HOLD_MINUTES` (10
minutes), and the airline's cancellation and baggage policies are copied into
the booking snapshot.

Round-trip holds also validate the segment relationship before starting the
transaction: the return flight must be different, depart no earlier than the
outbound arrival, and reverse the outbound route. These checks happen before
either cabin is held, so invalid round trips leave both inventories unchanged.

If the two legs use different airlines, the outbound airline's snapshot supplies
the extra-bag price, per-passenger bag-count limit, and cancellation tiers
(FLT-12(a)). Baggage weight is still checked against every segment cabin's
stored `maxBagKg`.

## Passenger details and final pre-payment summary

`POST /api/flight-bookings` is owner-only and accepts the booking ID and
passenger list for an active `PENDING_PAYMENT` hold. The service loads the
owner-scoped booking and calls `assertPayable()` before validating or writing
anything, so an expired hold returns `409 HOLD_EXPIRED` and another user's
booking returns `404 FLIGHT_BOOKING_NOT_FOUND`.

The list length must equal adults plus children plus infants. Passenger type is
checked against the outbound local departure date, dates of birth after the
current UTC calendar date are rejected, and today's date is valid. Each
passenger's extra bags are checked against the airline's per-passenger maximum
and every segment cabin's `maxBagKg`. Infants remain seat-free.

Passenger details can be submitted again while the hold is payable; a successful
request replaces the list. Fare totals continue to use the immutable segment
fare snapshots from the hold. Baggage is charged once per booking, and the
shared `roundMoney` helper preserves A-42 rounding. The conditional update
requires the booking to remain `PENDING_PAYMENT` and unexpired, preventing an
expiry race from saving passenger details after the hold ends.

The response is the owner-facing FLT-21 summary. It includes passengers,
baggage, pricing, status and flight snapshots, but never returns
`documentNumber`.

## Booking hold expiry and payability

`expireIfStale()` conditionally updates only an expired
`PENDING_PAYMENT` booking (`status` plus `expiresAt <= now`) to `EXPIRED`.
Only the caller that wins that update releases every segment through
`CabinInventoryService.release(..., session)`, in the same transaction. This
prevents the scheduled job and an access check from releasing the same seats
twice. `FlightBookingExpiryJob` scans the indexed stale holds every minute and
reuses this method.

List and detail access expire stale owner holds before returning them, so an
expired hold is never presented as live. `assertPayable(booking)` is the
reusable payment guard for Member 6: an expired or stale pending hold throws
`409 HOLD_EXPIRED`; an unexpired pending hold is accepted, while other booking
states are not payable. Cancelling the associated Stripe PaymentIntent on hold
expiry is waiting on Member 6's payment adapter. The actual payment endpoint
test remains deferred until that adapter is merged.

## Confirmed booking completion

`FlightBookingCompletionJob` runs every 10 minutes and calls
`completeFinishedBookings()`. The service uses the denormalized
`lastArrivalAt` value from the final segment and performs one conditional
update for bookings whose status is `CONFIRMED` and whose arrival is at or
before the current UTC time. It validates the
`CONFIRMED -> COMPLETED` transition with `assertBookingTransition`, sets
`completedAt`, and returns the number of modified bookings.

The conditional status filter makes repeated runs and multiple application
instances idempotent. The completion path never calls
`CabinInventoryService` and never changes flight cabin counters: seats remain
booked after the flight. A round trip is completed only after its return
segment's denormalized arrival time has passed. Completion errors are logged by
the scheduler without stopping future runs, and successful work is logged only
when at least one booking was completed.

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
(FLT-12). Cancellation is rejected once the outbound departure has passed (FLT-26).
`POST /api/flight-bookings/:id/cancel` first accepts `confirm: false` and returns the quote
without changing the booking. The confirmation call sends the quoted percent and amount back;
the service recomputes the quote and returns `409 REFUND_QUOTE_CHANGED` if either value changed.
This makes the user confirm the same amount that will be charged against the policy snapshot.

After confirmation, one transaction conditionally moves the booking from Confirmed to Cancelled,
releases every segment's booked seats and creates the refund record through Member 6's payment
service. The refund is submitted to Stripe after commit. A zero-dollar tier creates no refund
record. A failed Stripe request leaves the booking cancelled and the refund record marked failed
for the existing payment support flow.

## E-ticket PDF

`GET /api/flight-bookings/:id/e-ticket` is owner-only and returns a downloadable `application/pdf`
for Confirmed or Completed bookings. It uses the immutable flight snapshots, the generated booking
reference, passenger names and types, cabin, seat count, baggage and EGP totals. Each segment
shows both airport-local wall time and the authoritative UTC instant. Passenger document numbers
are omitted. A Pending Payment, Expired or Cancelled booking receives `409 ETICKET_NOT_AVAILABLE`.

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
the default result and are available with `status=EXPIRED`, matching A-36 and A-400.

Pagination is global across the eligible owner bookings before group labels are attached (A-401).
The list projection contains the booking reference, status, segment flight snapshot, cabin,
passenger count, amount and first departure date, but does not return the full passenger array.

`GET /api/flight-bookings/:id` applies the owner ID in the database query. A booking owned by
another user is indistinguishable from a missing booking and returns the standard 404. The
owner-facing summary includes segments, passengers, extra bags, pricing, status, reference and
dates. Passenger document numbers and policy/payment internals are omitted under A-402.

Both routes use DTO validation, cookie-auth Swagger documentation, the shared error format, and
the in-memory replica-set e2e harness. The e2e test also verifies owner isolation, expired
filtering, malformed IDs and the documented Swagger operation summaries.

## Payment confirmation

Member 6 verifies Stripe webhook signatures and calls the flight booking payment integration.
The confirmation transaction conditionally moves an unexpired Pending Payment booking to
Confirmed, transfers held seats to booked seats, assigns the unique reference and sends the
confirmation notification. If the hold expired first, the flight booking remains unconfirmed,
its seats are released once, and Member 6 requests a full late-payment refund.

For Member 3's FLT-06 scheduled-flight cancellation, `cancelBookingsForFlight(flightId, session)`
must run inside the same transaction that marks the flight Cancelled. It expires each affected
Pending Payment booking with `FLIGHT_CANCELLED` and releases all its held segments. It cancels
each affected Confirmed booking with a 100% provider refund and releases all booked segments.
The method returns affected passenger user IDs and refund IDs; Member 3 sends the
`FLIGHT_CANCELLED` notifications after commit and calls
`processProviderCancellationRefunds(refundIds)` to submit the refunds through Member 6.

## Likely TA questions

### How does owner isolation work, and why is the error 404 instead of 403?

Both list and detail queries include `request.user.id` as the owner. If another user's booking
is requested, it is indistinguishable from a missing booking and returns 404, so the endpoint
does not reveal that the resource exists.

### Why is Expired separate from the three groups, and why is the filter `status=EXPIRED`?

Upcoming, Past and Cancelled describe the user-facing trip groups. An expired payment hold is
not a trip and was not cancelled by the user, so it is excluded from the default list. The
explicit `status=EXPIRED` filter retrieves those records for support and review.

### Why is pagination global, and what is the in-memory trade-off?

The service selects the owner's eligible bookings, sorts and paginates that complete set, then
computes each returned item's group. This keeps page counts and group filtering consistent,
but it means the current read slice loads the eligible owner records in memory instead of
performing all grouping and pagination in MongoDB.

### What does the detail view hide, and why?

The owner-facing detail includes segments, passengers, extra bags, pricing, status, reference
and dates. It omits passenger document numbers, policy snapshots, policy acceptance and payment
internals because they are sensitive implementation or payment data rather than booking-summary
data required by FLT-21.

The detail response also includes `payment` and `refund`, each `null` when no record
exists. `payment` summarizes the latest attempt (id, status, amount, currency and
success time). `refund` summarizes the latest refund (id, status, amount, policy
percent and optional failure message). Stripe identifiers and client secrets are
never returned. These fields are detail-only; the booking list response is unchanged.

### How are prices rounded? Give the 2-adult, 2-infant example.

Each infant fare is rounded per segment with `roundMoney`, then the fare and total are rounded
to cents. For two adults and two infants at 33.33, the segment total is 66.66 + 3.33 + 3.33 =
73.32, not a grand-total rounding artifact such as 73.33.

### How does the cancellation endpoint make sure the user confirms the displayed refund?

The first call uses `confirm: false` and returns the refund percent and amount without mutation.
The second call includes both values. The service recomputes from the stored cancellation tiers
and current time; a changed quote returns 409 with the updated amount and leaves the booking and
inventory untouched.

### Where does a traveller see their refund status?

In the `refund` object on their owner-scoped `GET /api/flight-bookings/:id`
response. It includes the latest refund status, amount and policy percentage; it
is `null` when no refund exists.

### Why does the flight booking service call Member 6's payment service?

Member 6 owns payment records and Stripe communication. Member 4 owns the booking state and seat
inventory. The shared payment service creates a refund record inside the cancellation transaction
and submits it to Stripe after the transaction commits.

### How does the flight catalog cancel bookings when a moderator cancels a flight?

Member 3 calls `cancelBookingsForFlight(flightId, session)` inside the flight-cancellation
transaction. It returns the user and refund IDs so Member 3 can send notifications and process
refunds after commit. Pending holds expire and confirmed bookings receive a full provider refund.

### Why can a stale PENDING_PAYMENT hold appear in no group yet?

`groupFlightBooking` puts only an unexpired PENDING_PAYMENT hold in Upcoming. Once its
`expiresAt` has passed, it returns no group; the record is then omitted from the normal list
while the expiry transition and inventory release are handled by the hold-expiry integration.

### Why are infants treated differently from adults and children?

Infants are under two, pay 10% of the fare, and do not take a seat. Adults and children use
full fare and count toward the seat total, while the passenger-count and date-of-birth rules
are checked server-side.

### How can a round trip avoid a partial hold?

Both segment holds and the booking insert share one MongoDB transaction and
session. If either leg fails, MongoDB aborts the transaction, restoring the
outbound inventory and leaving no booking.

### How do concurrent holds avoid overselling?

The inventory service places the availability condition and `$inc` in one
atomic update. The booking service also retries transient transaction conflicts
around the entire transaction. The concurrency test keeps the strict result:
five successes for five seats, all other requests return
`NOT_ENOUGH_SEATS`, and `seatsAvailable` never becomes negative.

### Why is the hold price called preliminary?

The hold request contains counts but not passenger dates, names or baggage.
The server can calculate the fare and infant component immediately, but the
final baggage amount is only known at FLT-19. The details step therefore
recomputes the snapshot from the real passengers and bags.

### How do expiry races avoid double release?

Expiry filters on both `status: PENDING_PAYMENT` and `expiresAt <= now`.
Only the caller whose conditional update returns a booking proceeds to release
its segments. The update and releases are in one transaction, so a failed
release rolls back the state change.

### What happens when payment is attempted after expiry?

Member 6 calls `assertPayable()`. A stale pending hold or an already expired
booking produces `409 HOLD_EXPIRED`; the guard does not release inventory itself.
The expiry operation owns the transactional release.

## Moderator flight-booking views

`GET /api/flights/:id/bookings` and
`GET /api/flights/:id/passengers/export` are separate routes in
`FlightReservationsController`, so they do not change the flights module.
The service first loads the flight, returns 404 when it does not exist, and
checks that the authenticated airline moderator is assigned to the flight's
airline. The role decorator rejects other roles, including admins, for these
FLT-29 routes.

The moderator list is paginated with the shared `ListQueryDto` defaults and
contains only `CONFIRMED`, `COMPLETED` and `CANCELLED` bookings. It reports
passenger names and types, the cabin(s) used on the selected flight, the
booking seat count and status, plus each cabin's `seatsAvailable` value.
The CSV uses the same status filter, excludes document numbers, quotes every
cell, doubles embedded quotes, handles commas and newlines, and prefixes
formula-like cells beginning with `=`, `+`, `-`, `@`, tab or carriage return
with an apostrophe.

## Local times in booking responses

Hold, detail and list segment responses keep `departureAt` and `arrivalAt`
unchanged as UTC `Date` values and add `departureLocalTime` and
`arrivalLocalTime`. The service reads each airport's IANA timezone from the
read-only reference collection and uses the shared Luxon helper
`utcToLocal()`. That helper returns `YYYY-MM-DDTHH:mm` without a UTC offset;
the airport code and the stored UTC field identify the zone and instant.
When reference data is missing or malformed, only that segment's local field
is `null` and a warning is logged. No UTC fallback is fabricated.

## Additional likely TA questions

### Why are Completed bookings visible to the moderator?

FLT-29 explicitly requires the flight's bookings and the shared booking-state
contract defines Completed as the post-trip state of a confirmed booking.
The moderator view therefore includes Confirmed, Completed and Cancelled, while
pending, expired and other non-passenger states remain excluded.

### Why is documentNumber excluded?

The module stores it for booking validation, but the explicit Member 4 decision
for this implementation limits the airline-facing view to the operational
passenger data required by FLT-29. Neither the JSON moderator response nor the
CSV projection reads or serializes it.

### Why does an admin receive 403?

FLT-29 names the assigned airline moderator as its actor. The shared auth
contract says admin booking access must be provided by a separate explicit
admin endpoint, so admin is not an implicit bypass here.

### Why does a missing timezone not fail the whole booking response?

A-01 and A-57 require valid zones in official seeded data, but the endpoint is
defensive against malformed read-only data. It preserves the authoritative UTC
instant, returns `null` only for the affected local field, and logs the airport
code for repair.

### Does a local-time string include the UTC offset?

No. `utcToLocal()` formats a wall-clock value as `YYYY-MM-DDTHH:mm`. The
unchanged UTC field remains in the same response when an offset or exact
instant is needed.

## Frontend: the booking page `/flights/[id]/book` (Milestone 2)

One route, three steps, for travellers only. `requireUser()` sends guests to
`/login?returnTo=...`; admins and moderators go to `/forbidden`. The backend
still checks the role, the owner and every rule.

**Steps.** The page reads `GET /api/flight-bookings/:id` when the URL has
`?bookingId=`, and `getBookingStep(booking, now)` in
`components/flight-bookings/booking-utils.ts` picks what to show:

| Booking | Step |
| --- | --- |
| none | **Hold**: choose cabins and counts, `POST /api/flight-bookings/hold` |
| `PENDING_PAYMENT`, no passengers | **Passengers**: `POST /api/flight-bookings` |
| `PENDING_PAYMENT`, with passengers | **Summary**: review, edit, continue to payment |
| `PENDING_PAYMENT` past `expiresAt`, or `EXPIRED` | expired card, "Hold seats again" |
| `CONFIRMED` / `COMPLETED` | "already confirmed", link to `/bookings/flights/<id>` |
| `CANCELLED` / anything else | "no longer active", link to the booking |

A pending hold whose `expiresAt` has passed counts as expired even before the
backend job marks it, the same `<=` rule the backend uses. Only the passengers
and summary steps can save or pay.

**Resume.** After a successful hold, the form puts `?bookingId=` in the URL
with `router.replace`, so the server renders the next step. A refresh, or the
URL with only `?bookingId=`, resumes at the right step and never creates a
second hold. The booking drives the page: the return flight is loaded from the
booking's RETURN segment, and each leg's cabin is matched by flight id plus
cabin class because the detail has no `cabinId` (A-420). Those flights only
add baggage hints and airport time zones; the page still works without them.
If the booking cannot be loaded (other than 404), the hold form shows the
error and refuses to hold again.

**Passengers.** One block per counted seat (adults, then children, then
infants). Zod rules in `passenger-schema.ts` mirror the backend (name,
date of birth not in the future, passport/ID, bag weight ≥ 0.1 kg and within
the strictest leg's limit); the age rule and the airline's extra-bag limit are
checked by the backend only and shown as hints. Backend field errors such as
`passengers.0.fullName` appear under that field; others at the top of the form.
After saving, `router.refresh()` re-renders the server page, which now shows
the summary. Editing re-submits the whole list; document numbers are entered
again because the backend never returns them (A-418).

**Summary.** Each leg in its airports' own zones (`<LocalTime>` with the IANA
zone; the backend's local string if the zone is unknown), the travellers and
bags, and the backend's `fareTotal`, `baggageTotal` and `total`. "Continue to
payment" opens Member 6's `/checkout/FLIGHT/<id>` (one constant, A-419).

**Countdown.** `useHoldCountdown(expiresAt)` ticks every second and re-reads the
clock when the tab regains focus or becomes visible, because browsers slow
timers in background tabs. It always counts from the backend's `expiresAt`, so
a refresh shows the true time left. At zero, saving and payment are disabled.

**Rendering: SSR + client.** The page is a server component: it needs the
user's cookies to load their private booking, must pick the step before the
first paint, and must never be cached (`serverFetch` uses `no-store`). The
forms, the countdown and the inline editor are client components.

### Why does the page decide the step instead of the client?

The backend is the source of truth. Deciding on the server from
`GET /api/flight-bookings/:id` means a refresh, a shared link or a second tab
always shows the booking's real state, and the logic is a pure function that is
unit-tested in `tests/unit/flight-booking-steps.test.ts`.

### Can a refresh create a second hold?

No. Once a hold exists, its id is in the URL and the page shows the passenger
or summary step, never the hold form. If the booking cannot be loaded, the hold
form shows the error instead of the "Hold seats" button.

### What stops a traveller paying for an expired hold?

The page hides "Continue to payment" when the countdown reaches zero or the
booking is no longer pending, and the backend refuses both passenger saves
and payments after `expiresAt` (`HOLD_EXPIRED`).

## Frontend: my flight bookings `/bookings/flights` (Milestone 2)

A server-rendered list of the traveller's own bookings from `GET /api/flight-bookings`, for travellers
only (`requireRole('USER')`: guests go to login, admins and moderators to `/forbidden`).

**Tabs and URL.** `?group=upcoming|past|cancelled|expired&page=N` (Upcoming by default).
`booking-list-utils.ts` turns the tab into the backend's names: `group=UPCOMING|PAST|CANCELLED`, or
`status=EXPIRED` for expired holds (A-36), with `page` and a sort (Upcoming soonest first, the others latest
first, A-422). The tabs and the pagination are plain links, so the page needs no client JS and any view can
be shared or reloaded. Each tab has its own empty state; a page number past the end links back to page 1.

**Cards.** Reference (or "No reference yet" before payment), route, each leg's flight number and cabin, the
departure in the airport's local time, travellers, total and a status badge (GEN-11 lifecycle). List items
have no IANA zone, so the page reads every page of `GET /api/airports` (public, cached for an hour) to map
airport codes to zones for `<LocalTime>`. If that lookup fails, the card shows the backend's local time with
the airport code ("2026-11-30 08:00 CAI local"); the list never fails because of it.

**Links.** Every card links to `/bookings/flights/<id>` ("View details"). A pending hold also links back to
`/flights/<outbound>/book?bookingId=<id>` ("Continue booking") to finish it; an expired hold has no continue
link. The list has no `expiresAt`, so it trusts the status: the backend expires stale holds before listing
(A-421, A-424).

### Why is the bookings list SSR and not client-rendered?

The bookings are private and change after every hold, payment, cancellation and expiry, so they are read
with the user's cookies on each request. Keeping the tab and page in the URL makes the list shareable and
lets the server render the right tab straight away, with no loading flash or client state.

### How does the list know a held booking can still be paid?

It doesn't check the time itself: list items carry no `expiresAt`. The backend marks stale holds EXPIRED
before it lists, and only unexpired holds are in Upcoming, so a pending item was valid when the page loaded.
If it runs out meanwhile, the booking page shows the expired state and the backend refuses payment.

## Frontend: booking details `/bookings/flights/[id]` (Milestone 2)

One of the traveller's bookings in full, from `GET /api/flight-bookings/:id`, for travellers only
(`requireRole('USER')`). SSR + client: the server reads the private booking with the user's cookies on every
request; only the e-ticket and cancel buttons run in the browser.

**Not found.** A malformed id (which the backend would answer with 400) and a 404 (a missing booking or
another user's: the endpoint is owner-only) both show the route's `not-found.tsx`, with a link back to the
list. Other errors go to `error.tsx`.

**What it shows.** Reference and status badge, each leg with departure and arrival in their own airport's
local time (`airport-zones.ts` maps airport codes to zones from `GET /api/airports`, falling back to the
backend's local strings), cabin, travellers and bags, the price breakdown, the payment status (PAY-03) and the
refund status, amount and percent. A cancellation with no refund record shows "No refund": the backend
creates none for a 0 refund (A-424).

**Actions** (`detailActions` in `booking-details-utils.ts`, A-424): Confirmed bookings get the e-ticket and,
before departure, "Cancel booking"; Completed bookings get the e-ticket; a held booking with time left gets
"Continue booking"; an expired hold gets nothing. The e-ticket button refreshes the session first (the access
cookie lasts 15 minutes and `/api` requests are not refreshed by `proxy.ts`), then opens the PDF URL.

**Cancel with refund preview** (`cancel-booking.tsx`, A-423):
1. `POST /api/flight-bookings/:id/cancel` with `confirm: false` returns the refund quote.
2. Member 1's `ConfirmDialog` shows it ("You will get a refund of $315.50 (75%)…", or "No refund…").
3. Confirming sends `confirm: true` with the previewed `refundAmount` and `refundPercent`, copied exactly.
4. On `409 REFUND_QUOTE_CHANGED` the page previews again and shows the new quote; the dialog stays open, so
   nothing is cancelled without a second confirmation. The 409 body itself has no quote (the global error
   filter keeps only code, message and details).
5. On success the page is refreshed from the server and shows Cancelled with its refund.

The e-ticket and cancel flows are unit-tested. They were also run once with a scripted browser on the in-memory
backend, on bookings set to Confirmed directly in that database: PDF download, refund preview, "Keep booking",
cancellation with the seat released, and a quote that changed before confirming. The in-memory backend has no
Stripe keys, so that refund ended as "Refund failed". A booking paid and refunded through Stripe is still to be
checked.

### Why preview the refund again after a 409 instead of using the error's numbers?

The service attaches the new quote to the exception, but the global error filter only sends `code`, `message`
and `details`, so the browser never receives it. Previewing again is also safer: the user always confirms the
amount the server just computed.

### Why send the previewed numbers back on confirmation?

So the user is cancelled with the refund they saw. The backend recalculates and compares with strict
equality; if time crossed a refund tier in between, it refuses with `REFUND_QUOTE_CHANGED` instead of
silently applying a different refund.

### How does the e-ticket download survive an expired access cookie?

The button calls Member 1's `refreshSession()` before opening `/api/flight-bookings/:id/e-ticket`. If the
refresh fails, the session is over and the page asks the user to sign in again instead of opening a raw 401.

## Frontend: the airline moderator's bookings `/airline/flights/[id]/bookings` (Milestone 2)

One flight's bookings for the moderator of its airline (FLT-29), from `GET /api/flights/:id/bookings`. SSR +
client: the server reads the list with the moderator's cookies on every request; only the CSV link runs in the
browser.

**What it shows** (A-425). Seats remaining per cabin (always, even with no bookings), then a table with
reference, passenger names and types, cabin, seats and status. The items have no id, so the unique reference is
the row key. On a phone the table scrolls sideways inside its own box. The title comes from the public
`GET /api/flights/:id`, requested in parallel; if it fails, the page uses a plain title.

**Sort and pages.** `?sort=` and `?page=` are in the URL. `readModeratorSort` only lets through the three sorts
the page offers, because the backend answers 400 for others. Page links keep the sort; sort links go to page 1.

**Who gets in** (A-426). `requireModerator('AIRLINE')` sends guests to login and other roles to `/forbidden`. The
backend then checks that the flight belongs to the moderator's one airline: 403 shows its message, 404 and a
malformed id show `not-found.tsx`, anything else goes to `error.tsx`.

**CSV export** (`export-passengers-link.tsx`). A plain `<a href download>` to
`/api/flights/:id/passengers/export`. It is not a Next.js `Link`, which would prefetch the API route. A click
refreshes the session first, then opens the URL.

The filled table is covered by unit tests and was looked at with made-up rows; it is still to be checked with a
booking paid through Stripe.

### What stops a moderator reading another airline's passengers by changing the id in the URL?

The backend, not the page. `assertModeratorAssignment` compares the flight's `airlineId` with the one airline on
the moderator's account and answers 403 for both the list and the CSV. The page only shows that answer.

### Why can a booking list more passengers than seats?

Infants travel on an adult's lap and take no seat (FLT-12), so one adult with an infant is two passengers and one
seat.

### Why does the CSV contain more rows than the table?

The table is paginated and has one row per booking. The CSV is the passenger list of the whole flight: one row per
passenger, all pages, always newest booking first.

## Frontend: Playwright tests `frontend/e2e/flight-booking.spec.ts` (Milestone 2)

Three tests on the in-memory, seeded backend (never Atlas):

1. **Main flow:** a new traveller opens `/flights/[id]/book`, sees the "more infants than adults" error, holds
   seats for an adult and an infant, gets the backend's age error for a wrong date of birth, corrects it, adds a
   bag, checks the prices on the summary and follows "Continue to payment" to `/checkout/FLIGHT/<id>`.
2. **Held booking:** it is listed in `/bookings/flights`, its details show "Not paid yet" without e-ticket or
   cancel buttons, "Continue booking" resumes the same hold, and another traveller gets "Booking not found".
3. **Airline moderator:** after a hold, the flight's seats remaining go down by one, the CSV downloads, another
   airline's flight is refused, and a traveller is sent to the forbidden page.

### Why do the tests stop at checkout?

The in-memory backend has no Stripe keys, so no payment can succeed and no booking can become Confirmed through the
real flow. Faking a payment in the test would prove nothing. The payment is shown live with `stripe listen`.

### How do parallel tests avoid each other on one shared database?

Every test registers its own traveller and uses a seeded daily flight on a random day. The moderator test, which
counts seats, has a route of its own (SPX301).
