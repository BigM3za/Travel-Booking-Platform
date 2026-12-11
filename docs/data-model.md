# Data model

This is the single data design every module codes against.

- **Owner:** Member 1. Each entity's schema file is owned by the member named below; that member extends it through PRs (see "Changing the model").
- **Schema files:** `backend/src/<module>/schemas/*.schema.ts`, with shared enums and subschemas in `backend/src/common/`.
- **Tests:** `backend/test/schemas/data-model.spec.ts` builds every index and checks the uniqueness, validation and concurrency guarantees described here. Run them with `cd backend && npm run test:schemas`.
- **Agreements between modules:** in [docs/contracts/](contracts/).
- **Interpretations behind the design:** in [assumptions.md](requirements/assumptions.md), A-01 to A-47.

## 1. Conventions

| Topic | Rule |
|---|---|
| IDs | ObjectId `_id` everywhere, except reference data. Countries, cities, airports, attractions and currencies use their **original dataset ID as a string `_id`** (`"EG"`, `"cairo"`, `"CAI"`, `"att-1"`, `"USD"`), so graders' IDs work unchanged (A-43). Other collections store these strings directly (`cityId: "cairo"`, `departureAirport: "CAI"`). |
| Field names | camelCase. The dataset's snake_case columns become `iataCode`, `cityId`, `countryCode`, `attractionId`; the values are unchanged. |
| Dates and times | Instants (departures, holds, timestamps) are `Date` in UTC. Local flight times are computed from the airport's IANA `timezone` (GEN-06) and never stored, apart from `Flight.departureLocalDate`. Hotel stays and itinerary days are **calendar dates** stored as UTC midnight (A-02). |
| Money | Platform prices, payments and refunds are EGP numbers (`PLATFORM_CURRENCY`) rounded to 2 decimals with `roundMoney()` (A-67, A-42), and converted to minor units (piastres) only at the Stripe boundary (`toMinorUnits()`). Itinerary amounts keep their own currency from the supported list (A-29). |
| Timestamps | `timestamps: true` (`createdAt`, `updatedAt`) on every collection except the read-only reference data and append-only logs. |
| Soft flags | `isActive` on Airline, Hotel and Room (provider or room deactivation; A-19, HTL-06). `isHidden` on Post, Comment, Review and Itinerary (moderation; A-32). |
| Enums | String enums in `common/enums`, values in UPPER_SNAKE_CASE. Booking states are **only** `PENDING_PAYMENT`, `CONFIRMED`, `COMPLETED`, `EXPIRED`, `CANCELLED` (GEN-11, A-05), and `canTransition()` lists the legal moves. |
| Limits | Every Excel number lives in `common/constants.ts` (hold 10 min, page size 10, images 5 × 5 MB, 60 days, …). Use the constant, never a literal. |
| Validation layers | Schema validators and pre-validate hooks protect the stored data. Request DTOs (class-validator, Phase 2) give the field-level 400 errors. Business rules that need other documents (e.g. "departure not in the past", "no confirmed booking overlaps") live in services. |

### Embed or reference: the rule used throughout
- **Embed** when the data is bounded, owned by one parent, read together with it, and must change atomically with it. Examples: cabins in a flight, images, policies, booking snapshots, itinerary days.
- **Reference** when the data grows without bound, is shared, has its own lifecycle, or is edited, listed, paginated or reported on its own. Examples: rooms, comments, likes, reviews, payments, notifications.
- **Snapshots:** a booking copies what it agreed to (fare, room price, policies) instead of referencing the live value. The provider can then edit prices and policies without changing past bookings (FLT-05, HTL-05, A-35).

## 2. Entities by owner

| Module folder | Owner | Entities (collection) |
|---|---|---|
| `common/` | Member 1 | Enums, constants, `roundMoney`, subschemas `ImageRef`, `CancellationTier`, `PolicyAcceptance`, `Cancellation` (embedded only) |
| `reference-data/` | Member 1 | Country (`countries`), City (`cities`), Airport (`airports`), Attraction (`attractions`), Currency (`currencies`) |
| `notifications/` | Member 1 | Notification (`notifications`) |
| `audit/` | Member 1 | AuditLog (`audit_logs`) |
| `exchange-rates/` | Member 1 | ExchangeRate (`exchange_rates`) |
| `accounts/` | Member 2 | User (`users`), Session (`sessions`) |
| `flights/` | Member 3 | Airline (`airlines`), Flight (`flights`, with embedded Cabin) |
| `flight-bookings/` | Member 4 | FlightBooking (`flight_bookings`) |
| `hotels/` | Member 5 | Hotel (`hotels`), Room (`rooms`), RoomNight (`room_nights`), Review (`reviews`) |
| `hotel-bookings/` | Member 6 | HotelBooking (`hotel_bookings`) |
| `payments/` | Member 6 | Payment (`payments`), Refund (`refunds`), WebhookEvent (`webhook_events`) |
| `itineraries/` | Member 7 | Itinerary (`itineraries`, with embedded days, activities, budgets, transport costs) |
| `blog/` | Member 8 | Post (`posts`), Comment (`comments`), Like (`likes`) |
| `moderation/` | Member 8 | Report (`reports`) |

That is 26 collections. Airport sits in Member 1's `reference-data/` because all four official datasets are seeded and owned together; Member 3's `GET /api/airports` reads it through the model that reference-data exports.

## 3. Relationships

```mermaid
erDiagram
  COUNTRY ||--o{ CITY : "countryCode"
  CITY ||--o{ AIRPORT : "cityId"
  CITY ||--o{ ATTRACTION : "cityId"
  USER ||--o{ SESSION : "userId"
  USER }o--o| AIRLINE : "moderatorAssignment (AIRLINE)"
  USER }o--o| HOTEL : "moderatorAssignment (HOTEL)"
  AIRLINE ||--o{ FLIGHT : "airlineId"
  AIRPORT ||--o{ FLIGHT : "departure/arrivalAirport"
  FLIGHT ||--|{ CABIN : "embedded cabins[]"
  USER ||--o{ FLIGHT_BOOKING : "userId"
  FLIGHT ||--o{ FLIGHT_BOOKING : "segments[].flightId"
  CITY ||--o{ HOTEL : "cityId"
  HOTEL ||--o{ ROOM : "hotelId"
  ROOM ||--o{ ROOM_NIGHT : "roomId (unique per date)"
  HOTEL_BOOKING ||--o{ ROOM_NIGHT : "bookingId (HELD/BOOKED)"
  USER ||--o{ HOTEL_BOOKING : "userId"
  HOTEL ||--o{ HOTEL_BOOKING : "hotelId"
  HOTEL_BOOKING ||--o| REVIEW : "bookingId (unique)"
  HOTEL ||--o{ REVIEW : "hotelId"
  FLIGHT_BOOKING ||--o{ PAYMENT : "bookingType+bookingId"
  HOTEL_BOOKING ||--o{ PAYMENT : "bookingType+bookingId"
  PAYMENT ||--o{ REFUND : "paymentId"
  USER ||--o{ ITINERARY : "ownerId"
  ITINERARY ||--o| ITINERARY : "clonedFrom.itineraryId"
  USER ||--o{ POST : "authorId"
  POST ||--o{ COMMENT : "postId"
  POST ||--o{ LIKE : "postId (unique with userId)"
  USER ||--o{ REPORT : "reporterId"
  USER ||--o{ NOTIFICATION : "userId"
  USER ||--o{ AUDIT_LOG : "actorId"
```

Reports point at a post, comment, review or itinerary through `targetType` + `targetId` (a polymorphic reference, because the four live in collections owned by Members 5, 7 and 8).

## 4. Entities

In the tables below, **Req** names the Excel IDs or assumptions behind a field. Every collection also has `createdAt` and `updatedAt` unless noted.

### 4.1 Reference data (Member 1): read-only, seeded

| Entity | Fields | Notes |
|---|---|---|
| **Country** | `_id`=`code` (e.g. `EG`), `code` unique, `name`, `currency` | 8 rows. GEN-12, ITN-01. |
| **City** | `_id`=`cityId` (e.g. `cairo`), `cityId` unique, `name`, `countryCode` → Country, `timezone` (IANA, the zone of the city's airport) | 8 rows. A-02: the hotel's local "today". Index `{countryCode, name}`. |
| **Airport** | `_id`=`iataCode` (e.g. `CAI`), `iataCode` unique, `name`, `cityId` → City, `countryCode` → Country, `timezone` (IANA, from the official `time_zone` column) | 8 rows. FLT-02, GEN-06, A-01. Index `{cityId}` (ITN-26). |
| **Attraction** | `_id`=`attractionId` (e.g. `att-1`), `attractionId` unique, `name`, `cityId` → City | 8 rows. A-11. Index `{cityId}`. |
| **Currency** | `_id`=`code` (e.g. `USD`), `code` unique, `countryCodes[]` | 7 rows, derived from the distinct `Countries.currency` values (A-07). |

**Why string `_id`:** the official IDs are already unique and stable, graders send them, and every other module stores them. A separate ObjectId would force a lookup on every request and invite two IDs for one record (A-43).

### 4.2 Notification (Member 1): GEN-01, A-34
| Field | Type | Req |
|---|---|---|
| `userId` | ObjectId → User | recipient |
| `type` | `NotificationType` (BOOKING_CONFIRMED, BOOKING_CANCELLED, PAYMENT_FAILED, REFUND_CREATED, REFUND_STATUS_CHANGED, FLIGHT_SCHEDULE_CHANGED, FLIGHT_CANCELLED, ACCOUNT_SUSPENDED, ACCOUNT_REACTIVATED, PROVIDER_DEACTIVATED, PROVIDER_REACTIVATED) | A-34 |
| `title` (≤ 200), `message` (≤ 2000) | string | |
| `link` | `{ resourceType, resourceId }`, optional | |
| `readAt` | Date or null (null = unread) | GEN-01 mark as read |

- **Reference** (its own collection): unbounded per user, listed and updated one by one.
- **Indexes:** `{userId, createdAt:-1}` for the list, `{userId, readAt}` for the unread count.
- Written only through `NotificationsService.notify()` (Phase 3).

### 4.3 AuditLog (Member 1): GEN-07, A-33
| Field | Type |
|---|---|
| `actorId` | ObjectId → User |
| `actorRole` | Role |
| `action` | `AuditAction`: MODERATOR_CREATED, ACCOUNT_SUSPENDED, ACCOUNT_REACTIVATED, PASSWORD_RESET_BY_ADMIN, PROVIDER_DEACTIVATED, PROVIDER_REACTIVATED, REPORT_DISMISSED, CONTENT_HIDDEN, CONTENT_UNHIDDEN, CONTENT_DELETED, FLIGHT_CANCELLED, HOTEL_CREATED, ROOM_DEACTIVATED, ROOM_REACTIVATED, ROOM_DELETED, ROOM_DATES_BLOCKED, ROOM_DATES_UNBLOCKED |
| `targetType`, `targetId` | strings |
| `details` | small object, never secrets |

- Append-only (`createdAt` only). Written only through `AuditLogService.log()`.
- **Indexes:** `{createdAt:-1}`, `{action, createdAt:-1}`, `{actorId, createdAt:-1}`, `{targetType, targetId}`. These serve Member 2's `GET /api/admin/audit-logs`.

### 4.4 ExchangeRate (Member 1): ITN-18, A-28
- **Fields:** `base` (e.g. USD), `rateDate` (`YYYY-MM-DD` from the API), `rates` (Map code → number), `fetchedAt`, `source` (`FXRatesAPI`).
- **Index:** **unique `{base, rateDate:-1}`**, one cache entry per base per day. The same index finds the newest cached rates when the API is down.

### 4.5 User (Member 2): ACC-01, 04, 05, 07a, 09, 12–16, 18, GEN-13
| Field | Type and constraints | Req |
|---|---|---|
| `name` | string, trimmed, 1–100 | A-41 |
| `email` | string, trimmed, **stored lowercase**, unique | ACC-01 |
| `passwordHash` | string, `select: false` (salted hash only) | GEN-13 |
| `role` | `Role`: USER, ADMIN, AIRLINE_MODERATOR, HOTEL_MODERATOR; default USER, never taken from the register body | ACC-18 |
| `status` | `AccountStatus`: ACTIVE, SUSPENDED, DEACTIVATED | A-18 |
| `phone` | optional, E.164 (`+` and 7–15 digits) | A-41 |
| `preferredCurrency` | one of the supported currencies, default EGP (the platform currency) | ACC-09, A-07, A-67 |
| `termsAcceptedAt` | Date | ACC-01 |
| `mustChangePassword` | boolean | ACC-07a, ACC-13, A-17 |
| `failedLoginCount`, `lockedUntil` | number, Date or null | ACC-05, A-16 |
| `moderatorAssignment` | embedded `{providerType: AIRLINE or HOTEL, providerId}` | ACC-13 |
| `statusChangedAt`, `lastLoginAt` | Date or null | |

- **Rule:** a pre-validate hook requires exactly one assignment of the matching type for the two moderator roles, and none for other roles.
- **Embedded assignment:** it's 1:1, tiny, and read by the ModeratorAssignmentGuard on every moderator request.
- **One collection for all roles:** login, status checks and the admin list (ACC-14) work the same for everyone.
- **Indexes:**
  - **unique `{email}`** (lowercase storage makes it case-insensitive)
  - `{role, status, createdAt:-1}` (ACC-14)
  - `{moderatorAssignment.providerType, moderatorAssignment.providerId}`, partial (notify a provider's moderators, A-19)

### 4.6 Session (Member 2): ACC-06, ACC-19, A-15
- **Fields:** `userId`, `refreshTokenHash` (`select: false`; the raw token exists only in the httpOnly cookie), `lastActivityAt`, `expiresAt` (= lastActivityAt + 30 min, sliding), `revokedAt`, `userAgent`.
- **Reference** (its own collection): several per user, revoked one by one.
- **Indexes:**
  - `{userId, revokedAt}`, used to revoke all of a user's sessions on suspension, deactivation or password change
  - TTL `{expiresAt}` for housekeeping only. Validity is still checked in code on every request, because the TTL monitor runs about once a minute. A TTL index is acceptable here because no inventory depends on it.

### 4.7 Airline (Member 3): FLT-01, FLT-08, FLT-09, GEN-08, ACC-15
| Field | Type and constraints | Req |
|---|---|---|
| `name` | string 1–100 | FLT-01 |
| `code` | 2–3 uppercase letters or digits, unique | FLT-01, A-46 |
| `logo` | embedded `ImageRef` or null (max 1) | GEN-08 |
| `baggagePolicy` | embedded `{extraBagPrice > 0, maxExtraBags integer ≥ 0}`, optional until set | FLT-08 |
| `cancellationPolicy` | embedded `{tiers: CancellationTier[], updatedAt}`; thresholds unique (hook) | FLT-09 |
| `isActive` | boolean, default true. **Written by Member 2's provider deactivation** | ACC-15, A-19 |

- **Embedded policies:** there's exactly one of each, they're small, they're shown with the airline, and bookings copy them.
- **Index:** **unique `{code}`**.

### 4.8 Flight with embedded Cabin (Member 3): FLT-02–06, FLT-11, FLT-17, FLT-30
| Field | Type and constraints | Req |
|---|---|---|
| `airlineId` | ObjectId → Airline | |
| `flightNumber` | 2–8 uppercase letters or digits | FLT-03 |
| `departureAirport`, `arrivalAirport` | Airport `_id` (IATA); must differ (hook); locked once booked (service) | FLT-02, FLT-03, FLT-05 |
| `departureAt`, `arrivalAt` | Date (UTC); arrival after departure (hook) | FLT-03 |
| `departureLocalDate` | `YYYY-MM-DD` at the departure airport; recompute when `departureAt` changes | FLT-11, A-23 |
| `status` | `FlightStatus`: SCHEDULED, CANCELLED, DEPARTED | FLT-30, A-38 |
| `cabins[]` | embedded Cabin; each class at most once (hook) | FLT-04 |
| `cancelledAt` | Date or null | FLT-06 |

**Cabin** (`_id` = `:cabinId`):

| Field | Type and constraints |
|---|---|
| `cabinClass` | ECONOMY, PREMIUM_ECONOMY, BUSINESS or FIRST |
| `seatsTotal` | integer ≥ 1 |
| `seatsAvailable` | integer ≥ 0 |
| `seatsHeld` | integer ≥ 0 |
| `seatsBooked` | integer ≥ 0 |
| `price` | > 0; per adult or child; infants pay 10% |
| `freeBags` | integer ≥ 0 |
| `maxBagKg` | ≥ 1 |

**Invariant:** `seatsTotal = seatsAvailable + seatsHeld + seatsBooked`. It's checked on `save()`, and every atomic operation in [cabin-inventory.md](contracts/cabin-inventory.md) preserves it.

- **Why cabins are embedded:** the seat hold must be **one atomic conditional update** (FLT-22). With cabins inside the flight, `findOneAndUpdate` can match "this cabin has ≥ n seats available" and `$inc` the counters in the same operation. No read-then-write, no transaction for one-way trips.
- **Indexes:**
  - search: `{departureAirport, arrivalAirport, departureLocalDate, status}` (FLT-11)
  - **unique `{airlineId, flightNumber, departureLocalDate}`** (FLT-03)
  - `{status, departureAt}` for the Departed job (A-38)
  - `{airlineId, departureAt:-1}` for the moderator's list

### 4.9 FlightBooking (Member 4): FLT-12, 19, 21–26, 29, GEN-11, PAY-02
| Field | Type and constraints | Req |
|---|---|---|
| `userId` | ObjectId → User (owner) | ACC-11 |
| `status` | BookingStatus, default PENDING_PAYMENT | GEN-11 |
| `tripType` | ONE_WAY (1 segment) or ROUND_TRIP (2 segments) (hook) | FLT-12(a) |
| `segments[]` | embedded snapshot: `direction` (OUTBOUND or RETURN), `flightId`, `cabinId`, `cabinClass`, `airlineId`, `flightNumber`, airports, `departureAt`, `arrivalAt`, `unitFare`, `freeBags`, `maxBagKg` | FLT-12, FLT-23 |
| `passengerCounts` | `{adults ≥ 1, children, infants ≤ adults}` (hook) | FLT-12(b) |
| `seatCount` | = adults + children (hook); infants take no seat | FLT-12(b) |
| `passengers[]` | `{_id, type, fullName, dateOfBirth, documentNumber, extraBags[{weightKg}]}`; empty until details are added | FLT-19, A-20, A-21 |
| `pricing` | `{fareTotal, baggageTotal, total, currency: EGP}`, set by the server | FLT-19, PAY-04 |
| `policySnapshot` | `{cancellationTiers, baggagePolicy}` copied at hold time | A-35, FLT-26 |
| `policyAcceptance` | `{acceptedAt, policySnapshot}`; payment is refused without it | PAY-02 |
| `expiresAt` | hold time + 10 min | FLT-22 |
| `expiryReason` | HOLD_TIMEOUT or FLIGHT_CANCELLED | A-09 |
| `reference` | set at confirmation, unique once present | FLT-23 |
| `confirmedAt`, `completedAt` | Date | A-08 |
| `cancellation` | embedded Cancellation | FLT-26, FLT-06 |
| `firstDepartureAt`, `lastArrivalAt` | copied from the segments | A-36, A-08 |

- **Why embedded:** segments (≤ 2) and passengers (one booking's party) are bounded and owned by the booking, and the whole booking is created, paid and cancelled as one unit.
- **Why snapshots:** a later price or policy edit must not change the booking.
- **Indexes:**
  - **unique `{reference}`, partial** (only once it exists)
  - `{userId, status, firstDepartureAt:-1}` (FLT-25)
  - `{expiresAt}` partial on PENDING_PAYMENT (expiry job)
  - `{status, lastArrivalAt}` (completion job)
  - `{segments.flightId, status}` (FLT-29, FLT-06, the FLT-05 airport lock)
  - `{segments.airlineId, createdAt:-1}` and `{status, createdAt:-1}` (ACC-17)

### 4.10 Hotel (Member 5): HTL-01, 02, 09, 10, 12, 24, GEN-08, ACC-15
| Field | Type and constraints | Req |
|---|---|---|
| `name` (1–150), `address` (≤ 300), `description` (≤ 5000) | string | HTL-01 |
| `cityId` | City `_id`; `countryCode` is Country `_id` (kept consistent with the city) | HTL-01, HTL-11 |
| `images[]` | embedded ImageRef, max 5 | GEN-08 |
| `starClass` | integer 1–5 | HTL-01 |
| `amenities[]` | strings | HTL-01 |
| `policies` | embedded `{checkInTime "HH:mm", checkOutTime "HH:mm", cancellationTiers}`; thresholds unique (hook) | HTL-09, HTL-10 |
| `ratingAvg` (null when unrated), `ratingCount` | numbers, kept in step by the review service | HTL-12, HTL-24 |
| `isActive` | boolean. **Written by Member 2's provider deactivation** | ACC-15, A-19 |

- **Indexes:** `{cityId, isActive}`, `{countryCode, isActive}` (HTL-11), `{ratingAvg:-1}` (HTL-12).

### 4.11 Room (Member 5): HTL-03–06, HTL-15
| Field | Type and constraints | Req |
|---|---|---|
| `hotelId` | ObjectId → Hotel | |
| `name` | unique within the hotel | HTL-03 |
| `type`, `beds` (≥ 1), `maxOccupancy` (≥ 1), `pricePerNight` (> 0) | | HTL-03, HTL-05 |
| `availabilityRanges[]` | embedded `{_id, startDate, endDate}`, half-open `[start, end)`; must not overlap (hook) | HTL-04, A-24 |
| `isActive` | boolean | HTL-06 |

- **Reference, not embedded in Hotel:** rooms are individually bookable units, edited and deactivated on their own, and reservations point at them.
- **Ranges embedded:** they are few per room and only meaningful with the room.
- **Indexes:** **unique `{hotelId, name}`**, `{hotelId, isActive}`.

### 4.12 RoomNight (Member 5, written by Member 6): HTL-06, 08, 11, 18, A-45
| Field | Type |
|---|---|
| `hotelId`, `roomId` | ObjectIds |
| `date` | UTC midnight of the night |
| `kind` | HELD, BOOKED or BLOCKED |
| `bookingId` | HotelBooking `_id`, for HELD and BOOKED nights (hook) |
| `blockId` | groups one blocked range, for BLOCKED nights (hook) |
| `expiresAt` | for HELD nights (hook) |

**This is the overlap and concurrency guard for hotels.** Each occupied room-night is one document, with a **unique index `{roomId, date}`**:
- A reservation inserts all its nights in **one transaction**. If any night is already taken by a booking, an unexpired hold or a block, the insert hits a duplicate key and the whole transaction rolls back. All rooms succeed or none do (HTL-18).
- Blocking (HTL-06) inserts BLOCKED nights the same way, so a block can't land on a reserved night.
- Free nights have no document.

The full operations are in [room-availability.md](contracts/room-availability.md).

**Indexes:**
- unique `{roomId, date}`
- `{hotelId, date}` (search and the HTL-08 view)
- `{bookingId}` partial
- `{blockId}` partial
- `{expiresAt}` partial on HELD (expiry job)

### 4.13 Review (Member 5): HTL-23, HTL-24, GEN-10
- **Fields:** `bookingId` → HotelBooking (**unique**), `hotelId`, `userId` (the reservation's owner), `rating` (integer 1–5), `text` (≤ 1000), `isHidden`.
- **Reference:** listed per hotel with pagination, edited and deleted by the author, and reported on its own.
- **Indexes:** **unique `{bookingId}`**, `{hotelId, isHidden, createdAt:-1}` (HTL-24), `{userId}`.

### 4.14 HotelBooking (Member 6): HTL-16–18, 20–23, GEN-11, PAY-02
| Field | Type and constraints | Req |
|---|---|---|
| `userId`, `hotelId` | ObjectIds | |
| `hotelName`, `cityId` | snapshot for lists | |
| `status` | BookingStatus | GEN-11 |
| `checkIn`, `checkOut` | calendar dates (UTC midnight); `checkOut > checkIn` (hook) | HTL-18 |
| `nights` | integer ≥ 1 | |
| `rooms[]` | embedded ReservedRoom: `roomId`, `roomName`, `roomType`, `maxOccupancy`, `pricePerNight`, `adults`, `childrenAges[]` (0–17), `subtotal`. At least 1 room, no repeats, ≥ 1 adult in total, occupancy never exceeded (hook) | HTL-16, A-39 |
| `total`, `currency` | EGP, set by the server | HTL-16, PAY-04 |
| `policySnapshot` | `{cancellationTiers, checkInTime, checkOutTime}` copied at hold time | A-35 |
| `policyAcceptance` | `{acceptedAt, policySnapshot}` | PAY-02 |
| `expiresAt`, `expiryReason` | hold + 10 min | HTL-18 |
| `reference`, `confirmedAt`, `completedAt` | unique reference once confirmed | HTL-17, A-08 |
| `cancellation` | embedded Cancellation | HTL-21 |

- **Indexes:**
  - **unique `{reference}`, partial**
  - `{userId, status, checkIn:-1}` (HTL-20)
  - `{hotelId, status, checkIn}` (HTL-22, ACC-17)
  - `{expiresAt}` partial on PENDING_PAYMENT
  - `{status, checkOut}` (completion job)
  - `{rooms.roomId}` ("ever reserved", A-25)
  - `{status, createdAt:-1}`

### 4.15 Payment, Refund and WebhookEvent (Member 6): PAY-01, PAY-03
- **Payment** (one document per PaymentIntent attempt):
  - `bookingType` (FLIGHT or HOTEL) + `bookingId`, `userId`
  - `amount` (EGP, ≥ 0.50; Stripe also applies its own minimum), `currency`
  - `stripePaymentIntentId` (**unique**)
  - `status` (PENDING, SUCCEEDED, FAILED or CANCELLED), `attempt`, `failureMessage`, `succeededAt`
  - Never card data.
  - Indexes: `{bookingType, bookingId, createdAt:-1}`, `{userId, createdAt:-1}`.
- **Refund:**
  - `paymentId`, `bookingType` + `bookingId`, `userId`
  - `amount`, `currency`, `refundPercent`, `cancelledBy`
  - `stripeRefundId` (**unique, partial**)
  - `status` (PENDING, REFUNDED or FAILED), `failureMessage`
  - Indexes: `{bookingType, bookingId}`, `{userId, createdAt:-1}`.
- **WebhookEvent:** `_id` = Stripe event ID, `type`, `processedAt`. Inserting the ID first makes the webhook idempotent: a duplicate delivery hits the `_id` uniqueness and changes nothing.
- **Why separate collections:** a booking can have many payment attempts (retry) and refunds, each with its own lifecycle and Stripe ID, and the webhook looks them up by that ID. `bookingType + bookingId` is a polymorphic reference to either booking collection.

### 4.16 Itinerary (Member 7): ITN-01–21
| Field | Type and constraints | Req |
|---|---|---|
| `ownerId` | ObjectId → User | ITN-03 |
| `title` | 1–100 | ITN-01 |
| `countries[]` | ≥ 1 Country `_id` | ITN-01 |
| `startDate` | calendar date (UTC midnight) | ITN-01 |
| `visibility` | PUBLIC or PRIVATE, default PRIVATE | ITN-20 |
| `isHidden` | boolean | GEN-10 |
| `days[]` | embedded ItineraryDay, max 60 (hook) | ITN-05 |
| `transportCosts[]` | embedded `{_id, mode, fromCityId, toCityId, amount, currency, dayId}`; `dayId` must be one of `days` (hook) | ITN-16, A-47 |
| `clonedFrom` | `{itineraryId, authorId, authorName, title}` | ITN-21, A-31 |
| `dayCount`, `cityIds[]` | **derived** by the pre-validate hook | ITN-21 |

**ItineraryDay** (`_id` = `:dayId`):
- `cityId` (required)
- `notes` (≤ 2000)
- `activities[]`: `{_id, name 1–150, description, time "HH:mm"?, cost {amount, currency}?, images[] max 5}`
- `budgets[]`: `{_id, category FOOD, ACCOMMODATION, IN_CITY_TRANSPORT or ACTIVITIES, amount ≥ 0, currency, description}`

**Day number and date are never stored (A-44).** Day N is `days[N-1]`, and its date is `startDate + (N-1)` days. City groups (ITN-09) are runs of consecutive days with the same `cityId`, also computed on read. Adding, deleting or moving a day is a change to the array, so numbering, dates and groups can't go stale (ITN-07, ITN-08).

- **Why the whole plan is embedded:** it's bounded (60 days), always loaded with its ownership check, and add, delete, reorder and clone are each one atomic single-document write, so no transaction is needed. A clone is a deep copy with new `_id`s.
- **Top-level endpoints:** `/api/activities/:id`, `/api/budgets/:id` and `/api/transport-costs/:id` find the parent through multikey indexes on the embedded `_id`s.
- **Indexes:**
  - `{ownerId, updatedAt:-1}` (ITN-03)
  - `{visibility, isHidden, dayCount}`, `{visibility, countries}`, `{visibility, cityIds}`, text `{title}` (ITN-21)
  - `{days.activities._id}`, `{days.budgets._id}`, `{transportCosts._id}`
  - `{ownerId, visibility}` (BLG-12)
- **Rule for Member 7:** the derived `dayCount` and `cityIds` are only recomputed on `save()`. If you change `days` with `updateOne` or `findOneAndUpdate`, set them in the same update.

### 4.17 Post, Comment and Like (Member 8): BLG-01–12, GEN-10
- **Post:**
  - `authorId`, `title` (1–200), `body` (1–20000)
  - `tags[]`: max 5, each ≤ 30, **normalized by a setter** to trimmed, lowercase and de-duplicated
  - `images[]` (max 5)
  - `status` (DRAFT or PUBLISHED), `publishedAt`
  - `likeCount`, `commentCount`, `interactionScore` (= likes + comments, for BLG-09 ordering)
  - `isHidden`
  - **Tags are embedded strings, with no Tag collection:** a tag has no attributes of its own, and a multikey index answers "posts with tag X".
  - **Indexes:** `{status, isHidden, publishedAt:-1}`, `{status, isHidden, interactionScore:-1, publishedAt:-1}`, `{tags, status, publishedAt:-1}`, `{authorId, status, createdAt:-1}`, text `{title, tags}`.
- **Comment:**
  - `postId`, `authorId`, `body` (1–500), `isHidden`
  - **Reference:** unbounded per post, and each one is edited, deleted, reported and hidden on its own.
  - **Indexes:** `{postId, isHidden, createdAt}` (chronological), `{authorId}`.
- **Like:**
  - `postId`, `userId`, `createdAt`
  - **Unique `{postId, userId}`** (BLG-06). A second like fails even under concurrent requests. The post's counters change only when the insert or delete actually happened.

### 4.18 Report (Member 8): GEN-09, GEN-10
- **Fields:** `reporterId`, `targetType` (POST, COMMENT, REVIEW or ITINERARY), `targetId`, `reason` (1–500), `status` (OPEN, DISMISSED, CONTENT_HIDDEN or CONTENT_DELETED), `resolvedBy`, `resolvedAt`, `resolutionNote`.
- **Indexes:** **unique `{reporterId, targetType, targetId}`** (one report per user per item), `{status, createdAt:-1}`, `{targetType, targetId}`.

## 5. Cross-module rules

### Who writes which field
| Field | Owner | Also written by |
|---|---|---|
| `Flight.cabins[].seatsAvailable/Held/Booked` | Member 3 | Member 4, only through the operations in cabin-inventory.md |
| `RoomNight` documents of kind HELD and BOOKED | Member 5 | Member 6, inside the booking transaction (room-availability.md) |
| `Airline.isActive`, `Hotel.isActive` | Members 3 and 5 | Member 2 (provider deactivation, provider-status.md) |
| `isHidden` on Post, Comment, Review, Itinerary | Members 8, 5, 7 | Member 8's admin moderation (content-moderation.md) |
| `FlightBooking.status`, `HotelBooking.status` | Members 4 and 6 | Member 6's payment flow (confirm, expire), booking-states.md |
| `Hotel.ratingAvg`, `Hotel.ratingCount` | Member 5 (review service) | none |
| Notification, AuditLog | Member 1's services | every module, only through those services |

### Inventory invariants (graded heavily)
- **Flights:** for every cabin, `seatsTotal = seatsAvailable + seatsHeld + seatsBooked`. Seats move between the counters only with one conditional `findOneAndUpdate` + `$inc` (single leg) or inside a transaction (round trip). There's never a read followed by a separate write.
- **Hotels:** a room-night is taken if and only if a RoomNight document exists for it, and the unique `{roomId, date}` index makes double-claiming impossible.
- **Expiry:** holds expire after 10 minutes. A scheduled job **and** a check whenever a hold is used both release the inventory and set the booking to EXPIRED. TTL indexes are never used for inventory.

### Booking state machine (GEN-11)
`PENDING_PAYMENT → CONFIRMED → COMPLETED`, `PENDING_PAYMENT → EXPIRED`, `CONFIRMED → CANCELLED`. Anything else gets 409. Use `canTransition()` and a conditional update on the current status (for example `findOneAndUpdate({_id, status: PENDING_PAYMENT}, …)`), so two concurrent transitions can't both succeed. Details are in [booking-states.md](contracts/booking-states.md).

## 6. Index summary

| Purpose | Index |
|---|---|
| **Uniqueness** | `users.email`; `airlines.code`; `flights.{airlineId, flightNumber, departureLocalDate}`; `rooms.{hotelId, name}`; `room_nights.{roomId, date}`; `reviews.bookingId`; `likes.{postId, userId}`; `reports.{reporterId, targetType, targetId}`; `flight_bookings.reference` (partial); `hotel_bookings.reference` (partial); `payments.stripePaymentIntentId`; `refunds.stripeRefundId` (partial); `exchange_rates.{base, rateDate}`; `webhook_events._id`; the reference-data codes |
| **Concurrency** | `room_nights.{roomId, date}` (unique); the cabin `$elemMatch` hold on `flights._id`; partial `expiresAt` indexes on PENDING_PAYMENT bookings and HELD room-nights (expiry jobs) |
| **Search** | `flights.{departureAirport, arrivalAirport, departureLocalDate, status}`; `hotels.{cityId, isActive}`, `{countryCode, isActive}`, `{ratingAvg}`; `itineraries` visibility indexes and text `title`; `posts` status, tag, score and text indexes; `users.{role, status, createdAt}` |
| **Ownership and lists** | `{userId, status, …}` on both booking collections, payments, refunds and notifications; `itineraries.{ownerId, updatedAt}`; `posts.{authorId, …}` |
| **Jobs** | `flights.{status, departureAt}` (Departed); `flight_bookings.{status, lastArrivalAt}` and `hotel_bookings.{status, checkOut}` (Completed) |
| **Housekeeping** | TTL `sessions.expiresAt` |

## 7. Changing the model
- The owner of a schema changes it in their own PR and updates the matching section of this file in the same PR.
- A change to a field that another member writes or reads (section 5), or to anything in `common/`, needs a small separate PR reviewed by the Team Leader. Tell the affected members first.
- Adding an index for your own query is fine. Removing or changing a uniqueness or concurrency index is not, unless the contract is updated first.
- Run `npm run typecheck` and `npm run test:schemas` before opening the PR.
