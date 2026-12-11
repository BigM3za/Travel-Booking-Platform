# Assumptions and interpretations

Every place where the Excel (authoritative), the project PDF or the work plan is ambiguous, incomplete or contradictory is recorded here with a proposed interpretation.

- **Status:** `proposed` means it waits for the Team Leader (and the owning member where named). `confirmed` means agreed; it then becomes binding for the owner. `rejected` means replaced by a newer entry.
- **Adding entries:** members add new entries at the end of the file and never renumber existing ones. Numbers up to A-60 stay as they are.
- **Number blocks:** new entries use only your own block: Member 1 A-61 to A-99, Member 2 A-200+, Member 3 A-300+, Member 4 A-400+, Member 5 A-500+, Member 6 A-600+, Member 7 A-700+, Member 8 A-800+. Never add placeholder or "reserved" entries for someone else's numbers.
- **Duplicate check:** before committing, run the PowerShell one-liner in CLAUDE.md ("Sources of truth", Assumption numbers). It must print nothing.
- **Precedence:** the Excel wins over the PDF and the work plan (CLAUDE.md, "Sources of truth").

## Team Leader decisions

| Date | Decision | Entries |
|---|---|---|
| 2026-10-30 | Platform currency is **USD**. | A-06 confirmed |
| 2026-10-30 | The airport and city IANA time zone mapping is confirmed. | A-01, A-02 confirmed |
| 2026-10-30 | All proposed owners for IDs the work plan doesn't cover are confirmed. | traceability.md owner column and "Owners for IDs the work plan doesn't cover" |
| 2026-10-30 | Exchange rates follow ITN-18: if FXRatesAPI is down, use the last saved rates; error only when there is no saved rate. | A-28 confirmed |
| 2026-10-30 | `docs/team-work-plan.pdf` will be regenerated outside the repo workflow from the W-list below. The PDF isn't edited here. | W-01 to W-35 |
| 2026-10-30 | Work plan v2 (commit 9de32e2) is merged into `develop` and applies W-01 to W-35. | W-list applied |
| 2026-10-30 | Confirmed endpoints: `POST /api/auth/refresh` and `PATCH /api/admin/providers/:type/:id/deactivate` and `/reactivate` (Member 2); `POST /api/airlines/:id/logo` (Member 3); `POST /api/hotels/:id/images` and `DELETE /api/hotels/:id/images/:imageId` (Member 5); `PATCH /api/admin/content/:type/:id/hide` (Member 8); `GET /api/countries`, `/api/cities`, `/api/currencies`, `/api/attractions` (Member 1). | A-11, A-15, A-19, A-32, A-40 confirmed |
| 2026-11-06 | The instructors' 2026-11-03 update (project PDF, requirements Excel, reference datasets) is adopted. The seed takes airport time zones from the official `time_zone` column and refreshes the reference data on every run. | A-57; A-01, A-07, A-19 confirmed by the official files; A-02 extended; A-03 resolved; A-04 mostly resolved; A-12 superseded |
| 2026-10-30 | Every other `proposed` entry is the working interpretation for the data model and implementation. Owners may challenge one in their first PR; they must not silently do something else. | All remaining `proposed` entries |
| 2026-12-11 | Platform currency is **EGP**, as the course's final evaluation pack requires. | A-67 replaces A-06 |

Entries still marked `proposed` are the working interpretation (decision of 2026-10-30) until the Team Leader or the owning member confirms or replaces them.

## Reference data

### A-01: Airport IANA time zones (now an official column)
- **Sources:** FLT-02, FLT-03, GEN-06, PDF §5.1, Mock Data.xlsx `Airports.csv`
- **Ambiguity (until 2026-11-03):** FLT-02 says each airport has an IANA time zone, but the official dataset only had `iata_code, name, city_id, country_code`.
- **Interpretation:** each airport is stored with a `timezone` field (the schema field name is unchanged), and the original columns and IDs stay unchanged. Our mapping was CAI Africa/Cairo, DXB Asia/Dubai, LHR Europe/London, JFK America/New_York, CDG Europe/Paris, HND Asia/Tokyo, RUH Asia/Riyadh.
- **Update (2026-11-03):** the official `Airports.csv` now has a `time_zone` column, and PDF §5.1 says "each airport includes its IANA time zone". The official values match our mapping for all 7 airports, and the new FRA is Europe/Berlin. The seed now copies `time_zone` into `timezone` and has no hard-coded mapping. It refuses to run, before writing anything, if an airport has a blank or invalid zone. See A-57.
- **Owner:** Member 1 (seed), Member 3 (use)
- **Status:** confirmed (Team Leader, 2026-10-30), and confirmed by the official data (2026-11-03)

### A-02: Hotels and itineraries need a local "today"
- **Sources:** HTL-11, HTL-18, HTL-21, HTL-23, ITN-05
- **Ambiguity:** "check-in not in the past", "before the check-in date" and "after the check-out date" need a calendar date in some time zone. Hotels have no time zone in the data.
- **Interpretation:** the seed also gives each city the same IANA `timezone` as its airport, taken from the airport's official `time_zone` (table in reference-data.md). Every official city has exactly one airport. The new city `frankfurt` (DE) gets Europe/Berlin from FRA. The seed refuses to run if a city has no airport, or has airports in different zones. Hotel stay dates are calendar dates (stored as UTC midnight, `YYYY-MM-DD` in the API). "Today" for a hotel is today's date in its city's time zone.
- **Owner:** Member 1 (seed), Members 5 and 6
- **Status:** confirmed (Team Leader, 2026-10-30). Frankfurt added 2026-11-03 (A-57).

### A-07: Meaning of "supported currencies"
- **Sources:** GEN-12, ACC-09, ITN-14, ITN-16, ITN-18
- **Ambiguity:** GEN-12 requires seeding "supported currencies", but the reference data has no currency sheet.
- **Interpretation:** the supported list is the distinct `Countries.currency` values: AED, EGP, EUR, GBP, JPY, SAR, USD. The preferred currency (ACC-09), the budget entry currency (ITN-14, ITN-16) and the display currency (ITN-18) must come from this list; any other code gets a clear 400 "unsupported currency".
- **Update (2026-11-03):** PDF §5.1 now says "the supported currencies are the currency codes listed in the Countries.csv", which is this interpretation.
- **Owner:** Member 1 (seed and ExchangeRatesService), Members 2 and 7
- **Status:** confirmed by the official PDF (2026-11-03)

### A-11: Attractions are seeded but no requirement uses them
- **Sources:** PDF §5.1, Mock Data.xlsx `Attractions.csv`
- **Ambiguity:** no Excel row mentions attractions.
- **Interpretation:** they are seeded with their original IDs (PDF §5.1 requires it). A read-only list (`GET /api/attractions?cityId=`) may be offered so users can pick an attraction as an activity name (ITN-10). Nothing requires linking them.
- **Owner:** Member 1 (seed), Member 7 (optional use)
- **Status:** confirmed (Team Leader, 2026-10-30)

### A-12: Germany (DE) has no city, airport or attraction (superseded)
- **Sources:** Mock Data.xlsx
- **Ambiguity:** DE was a country with no data under it.
- **Interpretation:** DE stays as is and can be selected as an itinerary country (ITN-01). Days, hotels and flights can't be in Germany with the official data. No extra German data is invented.
- **Owner:** Member 1
- **Status:** superseded (2026-11-03). The official data now has the city `frankfurt`, the airport FRA and the attraction `att-8` in Germany, so German days, hotels and flights are possible (A-57).

### A-40: The read endpoints for countries, cities and currencies are missing
- **Sources:** ITN-01 ("countries selected from a predefined list"), ITN-05 ("predefined city list"), ACC-09, ITN-18, HTL-01
- **Ambiguity:** PDF §8 only lists `GET /api/airports`. Clients (Swagger, then the Milestone 2 frontend) have no way to read the valid countries, cities or currencies.
- **Interpretation:** Member 1 adds `GET /api/countries`, `GET /api/cities?countryCode=`, `GET /api/currencies` (and `GET /api/attractions?cityId=`, see A-11) as read-only public endpoints in a `reference-data` module.
- **Owner:** Member 1 (proposed)
- **Status:** confirmed (Team Leader, 2026-10-30)

## Requirement IDs

### A-03: Dependency IDs NEW-01, NEW-02, NEW-04, NEW-05, NEW-07 don't exist (resolved)
- **Sources:** the Dependencies column of ACC-06, ACC-12, FLT-02, FLT-05, FLT-06, FLT-22, HTL-01, HTL-18, HTL-23, ITN-01, ITN-05, ITN-18
- **Ambiguity:** there were no rows with these IDs. They looked like leftovers from before the sheet's IDs were renumbered.
- **Resolution (2026-11-03):** the instructors replaced every NEW-xx with a real ID in the Dependencies column, and in ITN-18's requirement text ("Booking prices are not converted (PAY-04)"). Four of our five guesses were right. NEW-02 was not.

  | Dangling ID | Referenced by | Our guess | Official replacement |
  |---|---|---|---|
  | NEW-01 | ACC-12, FLT-22, HTL-18, HTL-23 | GEN-11 (booking lifecycle) | **GEN-11** |
  | NEW-02 | FLT-05, FLT-06 | GEN-01 (in-app notifications) | **FLT-30** (flight status: only Scheduled flights are searchable, editable or bookable). GEN-01 was already listed separately. |
  | NEW-04 | ITN-18 | PAY-04 (single platform currency) | **PAY-04** |
  | NEW-05 | FLT-02, HTL-01, ITN-01, ITN-05 | GEN-12 (reference data seeding) | **GEN-12** |
  | NEW-07 | ACC-06 | ACC-19 (httpOnly cookie tokens) | **ACC-19** |

  Nothing changes in the code. FLT-05 (schedule change) and FLT-06 (flight cancellation) were already built around FLT-30's statuses (W-13). requirements.md no longer reports any unresolved dependency.
- **Owner:** Member 1
- **Status:** resolved by the instructors (2026-11-03)

### A-04: IDs used in the PDF or work plan that differ from the Excel
- **Sources:** PDF §8.1, §8.5, §8.8, §8.9; work plan Members 2, 5, 8
- **Ambiguity:**
  - ACC-03 and BLG-11 don't exist in the Excel.
  - PDF §8.8 and the work plan label `GET /api/itineraries/:id/hotels` as ITN-09, but the Excel's ITN-09 is day/city grouping; the itinerary hotel search is ITN-25.
  - PDF §8.1 labels `/auth/me` and `/users/me` as ACC-11, which is the ownership rule.
  - PDF §8.5 labels `PUT /hotels/:id/policies` as HTL-08, which is the room-status view.
- **Update (2026-11-03):** the new PDF fixes all of these except one. ACC-03 and BLG-11 are gone. `/itineraries/:id/hotels` is ITN-25. `/auth/me` is ACC-04, ACC-19. `PUT /hotels/:id/policies` is HTL-09, HTL-10. `GET /api/airports`, which the old PDF labelled FLT-03, FLT-11, is FLT-02. **Still different:** PDF §8.1 labels `GET /api/users/me` as ACC-11. Swagger keeps ACC-09 for it.
- **Interpretation:** Swagger summaries and commits use the Excel IDs:
  - register → ACC-01
  - tag and keyword search → BLG-08 and BLG-09
  - `/itineraries/:id/hotels` → ITN-25 (Member 5)
  - grouping → ITN-09 (Member 7)
  - `/auth/me` → ACC-04 and ACC-19
  - `/users/me` GET and PATCH → ACC-09
  - policies → HTL-09 and HTL-10

  The paths in PDF §8 don't change.
- **Owner:** Members 2, 5, 7, 8
- **Status:** proposed. Only `GET /api/users/me` still differs from the PDF since 2026-11-03.

## Bookings, payments and inventory

### A-05: Booking states (the work plan contradicts the Excel)
- **Sources:** GEN-11, FLT-22, HTL-18, HTL-23; work plan Member 4 item 4
- **Ambiguity:** the work plan lists the states "held, pending payment, confirmed, expired, cancelled". GEN-11 defines Pending Payment → Confirmed → Completed, Pending Payment → Expired, and Confirmed → Cancelled as the only transitions.
- **Interpretation:** the Excel wins. Both flight bookings and hotel reservations use exactly `PENDING_PAYMENT`, `CONFIRMED`, `COMPLETED`, `EXPIRED`, `CANCELLED`. There is no separate "held" state: a hold *is* a Pending Payment booking with an `expiresAt` 10 minutes ahead (FLT-22, HTL-18). Any other transition is rejected (409).
- **Owner:** Member 6 (contract), Member 4
- **Status:** proposed

### A-06: What the single platform currency is
- **Sources:** PAY-04, ITN-18
- **Ambiguity:** PAY-04 requires one currency but doesn't name it.
- **Interpretation:** **USD**, set once in config (`PLATFORM_CURRENCY=USD`). All flight and hotel prices, Stripe PaymentIntents and refunds use it. Booking prices are never converted (ITN-18). Itinerary budgets are converted separately.
- **Owner:** Member 1 (config), Member 6
- **Status:** superseded by A-67 (2026-12-11): the platform currency is now **EGP**. The 2026-10-30 decision for USD is kept here as a record.

### A-08: When a booking becomes Completed
- **Sources:** GEN-11, HTL-23
- **Ambiguity:** HTL-23 says a hotel reservation is Completed once its check-out date has passed. There is no equivalent rule for flights.
- **Interpretation:**
  - Hotels: Confirmed → Completed when today (hotel city time) is after the check-out date.
  - Flights: Confirmed → Completed once the arrival time (UTC) of the last segment has passed.
  - Both are applied by a scheduled job plus a check whenever the booking is read.
- **Owner:** Members 4 and 6
- **Status:** proposed

### A-09: A Pending Payment booking can't be "cancelled"
- **Sources:** GEN-11, FLT-06, ACC-15
- **Ambiguity:** GEN-11 allows Cancelled only from Confirmed. FLT-06 says "pending seat holds are released" when a flight is cancelled.
- **Interpretation:**
  - Pending Payment bookings only move to Confirmed or Expired.
  - When a flight is cancelled (FLT-06), its Pending Payment bookings are expired immediately and their seats released (state Expired, reason `FLIGHT_CANCELLED`). Their PaymentIntents are cancelled.
  - Users can't cancel a Pending Payment booking; it expires after 10 minutes.
  - When a provider is deactivated (ACC-15), payments for its Pending Payment bookings are refused and those bookings expire normally.
- **Owner:** Members 3, 4, 6
- **Status:** proposed

### A-20: How the flight hold relates to booking details
- **Sources:** FLT-19, FLT-21, FLT-22; PDF §8.4 (`POST /flight-bookings/hold` and `POST /flight-bookings`)
- **Ambiguity:** FLT-22 creates the Pending Payment booking "when a user proceeds to payment". FLT-19 collects passengers "during booking". The PDF has two endpoints but doesn't give their order.
- **Interpretation:**
  1. `POST /api/flight-bookings/hold` takes the flight(s), cabin and passenger counts by type. It atomically reserves the seats and creates the Pending Payment booking with `expiresAt = now + 10 min`.
  2. `POST /api/flight-bookings` takes the hold ID, passenger details and baggage, and must happen before the hold expires. It prices and stores the booking.
  3. Then come policies (PAY-02), then payment (PAY-01).

  Member 4 may instead merge the two steps into one if Member 6 agrees; the result must be written down in docs/contracts/.
- **Owner:** Member 4 (with Member 6)
- **Status:** proposed

### A-21: The date a passenger's age is measured on
- **Sources:** FLT-12(b)
- **Ambiguity:** whether a passenger counts as adult, child or infant depends on the date the age is measured.
- **Interpretation:** age is measured on the outbound flight's departure date (local date at the departure airport). The same type applies to both legs of a round trip.
- **Owner:** Member 4
- **Status:** proposed

### A-22: How "days remaining" is computed for refund tiers
- **Sources:** FLT-09, HTL-10, FLT-26, HTL-21
- **Ambiguity:** whole days or partial days, and in which time zone.
- **Interpretation:**
  - Flights: `floor((departureUtc − nowUtc) / 24 h)`.
  - Hotels: check-in date − today's date in the hotel city's time zone, in whole days.
  - Then pick the tier with the highest threshold ≤ that number. If none applies, the refund is 0%.
  - The tiers used are the ones copied onto the booking when it was created (CLAUDE.md: "Refunds follow the policy that applied to the booking").
- **Owner:** Members 3, 4, 5, 6
- **Status:** proposed

### A-35: What is stored when policies are accepted
- **Sources:** PAY-02; CLAUDE.md "Payments"
- **Ambiguity:** PAY-02 only requires a timestamp.
- **Interpretation:** the booking stores `policyAcceptance = { acceptedAt, policySnapshot }`, where the snapshot is a copy of the cancellation tiers plus the baggage policy (flights) or the check-in/out times (hotels) as shown. Refunds use this snapshot.
- **Owner:** Member 6
- **Status:** proposed

### A-36: Grouping into Upcoming, Past and Cancelled
- **Sources:** FLT-25, HTL-20
- **Ambiguity:** the requirements don't say where Pending Payment and Expired bookings go.
- **Interpretation:**
  - Upcoming = Confirmed with a future departure or check-in, plus unexpired Pending Payment.
  - Past = Completed (and Confirmed whose date has passed, until the job marks them).
  - Cancelled = Cancelled.
  - Expired bookings are excluded by default but can be listed with `status=EXPIRED`.
- **Owner:** Members 4 and 6
- **Status:** proposed

### A-37: E-ticket format
- **Sources:** FLT-23
- **Ambiguity:** the work plan says only "e-ticket", but FLT-23 says "downloadable e-ticket (PDF)".
- **Interpretation:** `GET /api/flight-bookings/:id/e-ticket` returns `application/pdf`, for Confirmed (and Completed) bookings only. Any other state gets 409.
- **Owner:** Member 4
- **Status:** confirmed by Member 4 for FLT-23 implementation

## Flights

### A-23: "Same departure date" for duplicate flight numbers
- **Sources:** FLT-03
- **Ambiguity:** the date could be the UTC date or the local date.
- **Interpretation:** the local calendar date at the departure airport, stored as a `departureLocalDate` field with a unique index on (airline, flightNumber, departureLocalDate).
- **Owner:** Member 3
- **Status:** proposed

### A-38: How flights become Departed
- **Sources:** FLT-30
- **Ambiguity:** the requirement doesn't say how the status changes.
- **Interpretation:** a scheduled job sets Scheduled → Departed once the departure time passes. Search, edit and booking also check `departureUtc > now`, so a late job never lets a departed flight be booked.
- **Owner:** Member 3
- **Status:** proposed

## Hotels

### A-24: Rooms with no availability range
- **Sources:** HTL-04, HTL-11, HTL-15, HTL-18
- **Ambiguity:** HTL-04 defines "date ranges when a room is bookable" but doesn't say what happens with no range.
- **Interpretation:** a room is bookable for a stay only if every night of the stay falls inside one of its availability ranges, is not blocked, and is not taken by a Confirmed or unexpired Pending Payment reservation. A room with no ranges is never bookable. The seed defines ranges for demo rooms.
- **Owner:** Members 5 and 6
- **Status:** proposed

### A-25: "Rooms that have never been reserved" (HTL-06)
- **Sources:** HTL-06
- **Ambiguity:** it isn't clear whether expired or cancelled reservations count as "reserved".
- **Interpretation:** a room counts as reserved if any hotel reservation in any state ever referenced it. This keeps booking history intact. Such rooms can only be deactivated.
- **Owner:** Member 5
- **Status:** proposed

### A-26: Which rooms count towards guest capacity in search
- **Sources:** HTL-11
- **Ambiguity:** "at least that many rooms free … whose combined maximum occupancy covers the guests" doesn't say which N rooms.
- **Interpretation:** a hotel qualifies if, among its free rooms for the whole stay, the N rooms with the largest maximum occupancy add up to at least the guest count.
- **Owner:** Member 5
- **Status:** proposed

### A-27: No date-specific pricing
- **Sources:** HTL-03, HTL-05, HTL-12; work plan Member 5 item 3 ("price changes")
- **Ambiguity:** the work plan mentions "price changes" with availability, but the Excel only has one price per night per room, which HTL-05 lets the moderator edit.
- **Interpretation:** there is no per-date or seasonal pricing. "Price changes" means editing the room's price (HTL-05), which doesn't affect existing reservations.
- **Owner:** Member 5
- **Status:** proposed

### A-39: Children's ages and occupancy
- **Sources:** HTL-16
- **Ambiguity:** whether children count towards a room's maximum occupancy.
- **Interpretation:** adults are 18+ and children are 0-17, with ages given per child. Adults and children both count towards a room's maximum occupancy. The price is per room per night, not per guest.
- **Owner:** Member 6
- **Status:** proposed

## Accounts

### A-15: Session expiry and refresh tokens
- **Sources:** ACC-06, ACC-19
- **Ambiguity:** "no authenticated request for 30 minutes" is an inactivity timeout. ACC-06 and ACC-19 also mention access and refresh tokens and revoking on the server.
- **Interpretation:**
  - Short-lived access JWT (≤ 15 min) in an httpOnly cookie.
  - Refresh token in a second httpOnly cookie, stored hashed in a server-side session record with `lastActivityAt`.
  - Each authenticated request slides the 30-minute inactivity window. After 30 idle minutes the session is invalid.
  - Logout revokes the session record and clears both cookies.
  - Member 2 adds `POST /api/auth/refresh`, which isn't in PDF §8.
- **Owner:** Member 2
- **Status:** confirmed (Team Leader, 2026-10-30)

### A-16: Failed-login lockout scope
- **Sources:** ACC-05
- **Ambiguity:** whether failures are counted per account or per IP address.
- **Interpretation:** the counter is per account (email), stored on the user. While locked, even a correct password gets the lockout message with the remaining time. For unknown emails, the generic message is returned and nothing is stored.
- **Owner:** Member 2
- **Status:** proposed

### A-17: Temporary passwords
- **Sources:** ACC-07a, ACC-13
- **Ambiguity:** what an account with a temporary password may do before changing it.
- **Interpretation:** the account gets `mustChangePassword = true`. Until it changes the password, only `GET /api/auth/me`, `PATCH /api/auth/change-password` and `POST /api/auth/logout` are allowed; everything else returns 403 "password change required".
- **Owner:** Member 2
- **Status:** proposed

### A-18: Deactivated and suspended accounts
- **Sources:** ACC-04, ACC-12, ACC-15, ACC-16
- **Ambiguity:** both statuses block login, but the requirements don't say how they differ or how a self-deactivated account comes back.
- **Interpretation:**
  - Account status is `ACTIVE`, `SUSPENDED` (by an admin) or `DEACTIVATED` (by the user).
  - Both non-active statuses block login and every authenticated request. Suspended accounts get "account suspended"; deactivated accounts get "account deactivated".
  - "Upcoming Confirmed bookings" means Confirmed flight bookings with a future departure or Confirmed hotel reservations with a future check-out.
  - Only an admin can reactivate a deactivated account, using the same reactivate endpoint.
- **Owner:** Member 2
- **Status:** proposed

### A-19: Provider (airline or hotel) deactivation endpoints
- **Sources:** ACC-15
- **Ambiguity:** ACC-15 requires deactivating and reactivating a hotel or airline, but PDF §8.2 has no endpoint for it.
- **Interpretation:**
  - Member 2 adds `PATCH /api/admin/providers/:type/:id/deactivate` and `/reactivate`, with `type` = `airline` or `hotel`.
  - These set `isActive` on the Airline or Hotel document (a field owned by Members 3 and 5), audit-log the action and notify the provider's moderator.
  - Search and booking (Members 3 to 6) exclude inactive providers. A moderator of an inactive provider can still log in.
- **Update (2026-11-03):** PDF §8.2 now lists exactly these two endpoints for ACC-15 ("Here, :type is hotel or airline"). It adds that a deactivated provider is hidden from search and can't be booked, that its existing Confirmed bookings stay valid, and that affected parties get an in-app notification. This matches ACC-15 and this entry.
- **Owner:** Member 2, with Members 3 and 5
- **Status:** confirmed (Team Leader, 2026-10-30), and confirmed by the official PDF (2026-11-03)

### A-41: Profile field formats
- **Sources:** ACC-01, ACC-09
- **Ambiguity:** the Excel gives no format for name or phone.
- **Interpretation:**
  - Name: trimmed, 1-100 characters.
  - Phone: optional, E.164-style (`+` and 7-15 digits).
  - Email: stored lowercase, unique case-insensitively.
  - Preferred currency: from the supported list (A-07), defaulting to the platform currency.
- **Owner:** Member 2
- **Status:** proposed

## Itineraries

### A-28: Exchange-rate behaviour (the Excel differs from the work plan)
- **Sources:** ITN-18; work plan Member 1 item 8 and Member 7 rules
- **Ambiguity:** the work plan asks for "clear errors for … the API being down". ITN-18 says to fall back to the last cached rates.
- **Interpretation:**
  - FXRatesAPI is called at most once per day per base currency, and the rates are cached in an `exchange_rates` collection with their rate date.
  - If the API is down, the last cached rates are used and their (older) rate date is shown.
  - An error is returned only for an invalid or unsupported currency (400), a missing rate for a pair (422), or the API being down with no cache at all (503).
- **Owner:** Member 1 (service), Member 7
- **Status:** confirmed (Team Leader, 2026-10-30): follow ITN-18 and fall back to the last saved rates

### A-29: The currency of budget entries
- **Sources:** ITN-14, ITN-16, ITN-18
- **Ambiguity:** whether all entries share one currency.
- **Interpretation:** each budget entry, activity cost and transport cost stores its own amount and currency (from the supported list). The budget summary converts everything to the user's preferred currency, or to a `currency` query parameter if one is given.
- **Owner:** Member 7
- **Status:** proposed

### A-30: Day cities versus itinerary countries
- **Sources:** ITN-01, ITN-05
- **Ambiguity:** whether a day's city must be in one of the itinerary's countries.
- **Interpretation:** this is not enforced. The Excel doesn't require it, and inventing the rule could block valid plans. The city must exist in the reference list.
- **Owner:** Member 7
- **Status:** proposed

### A-31: What a clone contains
- **Sources:** ITN-21; work plan Member 7 item 7
- **Ambiguity:** ITN-21 lists days, activities and budgets; the work plan adds transport costs.
- **Interpretation:**
  - The clone copies days, activities (with references to their images), budget entries and transport costs. It keeps the start date and title, and is private.
  - It stores `clonedFrom: { itineraryId, authorId, authorName }`, so attribution survives even if the original is later deleted (ITN-01).
  - Images are shared files: deleting an image from the clone removes only the clone's reference.
- **Owner:** Member 7
- **Status:** proposed

## Community and moderation

### A-32: Report targets and the admin "hide" action
- **Sources:** GEN-09, GEN-10; work plan Member 8 item 6 ("possibly reviews and public itineraries")
- **Ambiguity:** the work plan says reviews and public itineraries are "possibly" reportable, and PDF §8.2 only has a delete endpoint, while GEN-10 also requires hiding.
- **Interpretation:**
  - The reportable types are fixed by GEN-09: post, comment, review, itinerary. There is one report per user per item (unique index).
  - GEN-10 also requires hiding content directly, so Member 8 adds `PATCH /api/admin/content/:type/:id/hide`, which takes `{ hidden: true or false }` so admins can also unhide.
  - Hidden content has `isHidden = true`. Public lists exclude it; only its author and admins can see it.
  - Members 5 and 7 add `isHidden` to Review and Itinerary.
- **Owner:** Member 8, with Members 5 and 7
- **Status:** confirmed (Team Leader, 2026-10-30)

### A-33: Audit log scope
- **Sources:** GEN-07; work plan Members 2 and 8; CLAUDE.md
- **Ambiguity:** GEN-07 names only "suspensions, deletions".
- **Interpretation:** an entry is written for:
  - moderator creation
  - account suspend and reactivate
  - provider deactivate and reactivate
  - admin password reset
  - report resolution
  - hide, unhide and delete of content
  - flight cancellation by a moderator
  - hotel creation by an admin, and a hotel moderator deactivating, reactivating or deleting a room, or blocking or unblocking its dates (added 2026-11-20 for Member 5, HTL-01 and HTL-06)

  Each entry stores the actor, action, target type and ID, a short details object, and a timestamp.
- **Owner:** Member 1 (service), Members 2, 3, 5, 8
- **Status:** proposed

### A-34: Which events send notifications
- **Sources:** GEN-01, ACC-15, FLT-05, FLT-06, FLT-23, HTL-17, PAY-03; work plan Member 6
- **Ambiguity:** the triggers are spread across several rows.
- **Interpretation:** notifications are sent for:
  - booking or reservation confirmed
  - booking cancelled (by the user or the provider)
  - refund created and refund status change
  - payment failed
  - flight schedule change
  - flight cancelled
  - account suspended or reactivated
  - provider deactivated or reactivated (sent to its moderator)

  Each notification has a type, title, message, a link (resource type and ID), `readAt` and `createdAt`. `GET /api/notifications` also returns `unreadCount`.
- **Owner:** Member 1 (service), Members 2 to 6
- **Status:** proposed

## Cross-cutting

### A-10: Frontend-only requirements in Milestone 1
- **Sources:** GEN-03, GEN-04, GEN-14, GEN-15, GEN-16, GEN-17, ACC-10, and the UI parts of ACC-04 and GEN-02
- **Ambiguity:** these describe UI behaviour, but Milestone 1 is backend only and is graded through Swagger.
- **Interpretation:** they are marked `Milestone 2 (frontend)` in traceability.md. The backend parts are still delivered in Milestone 1: field-level validation errors (GEN-02), empty list envelopes rather than errors (GEN-04), 401 for guests (ACC-10), the role in the login and me responses (ACC-04), and understandable error messages (GEN-16).
- **Owner:** all
- **Status:** proposed

### A-13: Where images are stored
- **Sources:** GEN-08
- **Ambiguity:** "stored on the server and served by URL".
- **Interpretation:**
  - Files are saved on the backend's local disk under `backend/uploads/` (git-ignored) and served statically at `/uploads/<file>`. Only metadata (URL, MIME type, size, original name) goes into MongoDB.
  - The type is checked against both the MIME type and the file signature (JPG or PNG only). Each file is ≤ 5 MB.
  - The per-entity limits are 5 per post, activity or hotel and 1 airline logo.
  - Because the database is shared, an image uploaded on one member's machine isn't served from another's. That's acceptable for development, and the final demo runs from one machine.
- **Owner:** Member 1 (validation service); Members 3, 5, 7, 8
- **Status:** proposed

### A-14: Pagination
- **Sources:** GEN-05
- **Ambiguity:** "page size 10" could mean exactly 10 or a default of 10.
- **Interpretation:** every list endpoint accepts `page` (default 1) and `limit` (default **10**, max 50), and returns `{ items, page, limit, total, totalPages }`. Clients that send nothing get 10 rows per page, as the Excel requires.
- **Owner:** Member 1 (shared DTO), all
- **Status:** proposed

## Data model (Phase 1)

These come from designing the schemas in `docs/data-model.md`. Like the other `proposed` entries, they are the working interpretation; owners may challenge them in their first PR.

### A-42: How money is stored
- **Sources:** PAY-04, FLT-12 (infant 10% fare), FLT-09, HTL-10 (percentage refunds), PAY-01
- **Ambiguity:** the requirements say USD everywhere but not how fractions of a cent are handled.
- **Interpretation:** Platform amounts (EGP since A-67) are stored as numbers rounded to 2 decimals with the shared `roundMoney()` (`backend/src/common/money.ts`), after every multiplication by a percentage. They are converted to integer minor units (cents, piastres) only when calling Stripe (`toMinorUnits()`).
- **Owner:** Member 1 (helper), Members 4, 6
- **Status:** proposed

### A-43: Reference data keeps its original IDs as `_id`
- **Sources:** GEN-12, FLT-02, PDF §5.1
- **Ambiguity:** whether seeded reference records get new ObjectIds or keep their dataset identifiers.
- **Interpretation:** each country, city, airport, attraction and currency uses its original identifier as a string `_id` (`EG`, `cairo`, `CAI`, `att-1`, `USD`), and also keeps it in its original column (`code`, `cityId`, `iataCode`, `attractionId`). Other collections store these strings directly. Graders' IDs therefore work in every endpoint without translation.
- **Owner:** Member 1
- **Status:** proposed

### A-44: Itinerary day numbers and dates are derived, not stored
- **Sources:** ITN-05, ITN-07, ITN-08, ITN-09
- **Ambiguity:** how numbering, dates and city groups stay consistent after adding, deleting or moving days.
- **Interpretation:** days are an ordered embedded array. Day N is `days[N-1]` and its date is `startDate + (N-1)` days. City groups are runs of consecutive days with the same city. All of these are computed when reading and never stored, so a change to the array can't leave them stale. Each day keeps a stable `_id` for `/days/:dayId`.
- **Owner:** Member 7
- **Status:** proposed

### A-45: How hotel overlap is prevented
- **Sources:** HTL-06, HTL-18, HTL-21
- **Ambiguity:** the requirements say what to reject but not how to guarantee it under concurrency.
- **Interpretation:** every occupied room-night is one `room_nights` document (HELD, BOOKED or BLOCKED) with a unique index on (room, date). A reservation inserts all its nights in one transaction; any taken night causes a duplicate-key error and rolls back the whole reservation. See docs/contracts/room-availability.md.
- **Owner:** Member 5 (model), Member 6 (writes)
- **Status:** proposed

### A-46: Airline code format
- **Sources:** FLT-01
- **Ambiguity:** FLT-01 lists a code but no format.
- **Interpretation:** 2-3 uppercase letters or digits (IATA style, for example `MS`), unique across airlines. Flight numbers are 2-8 uppercase letters or digits (for example `MS777`).
- **Owner:** Member 3
- **Status:** proposed

### A-47: Transport costs belong to a day
- **Sources:** ITN-07, ITN-16
- **Ambiguity:** ITN-16 gives each transport cost a day, but ITN-07 doesn't say what happens to it when that day is deleted.
- **Interpretation:** a transport cost references one day of the same itinerary. Deleting the day deletes its activities, budget entries and transport costs, and budget totals are recalculated.
- **Owner:** Member 7
- **Status:** proposed

### A-48: Room status view for holds and closed dates
- **Sources:** HTL-08
- **Ambiguity:** HTL-08 has only Available, Booked (with reference) and Blocked, but a night can also be held or outside every availability range.
- **Interpretation:**
  - A night held by an unexpired Pending Payment reservation shows as Booked with that reservation's ID and status, because there is no reference before confirmation.
  - A night outside every availability range shows as Blocked with reason `NOT_OPEN`.
  - A moderator block shows as Blocked with reason `BLOCKED_RANGE`.
- **Owner:** Member 5
- **Status:** proposed

### A-49: Hidden reviews and the average rating
- **Sources:** HTL-23, HTL-24, GEN-10
- **Ambiguity:** whether a review hidden by an admin still counts towards the hotel's rating.
- **Interpretation:** no. Hidden reviews are left out of `ratingAvg` and `ratingCount`, which are recalculated when a review is hidden, unhidden or deleted.
- **Owner:** Member 5
- **Status:** proposed

### A-50: Deactivated users' content
- **Sources:** ACC-12, GEN-10
- **Ambiguity:** whether hiding a deactivated user's posts and public itineraries reuses the moderation `isHidden` flag.
- **Interpretation:** no. Public queries exclude posts and itineraries whose author is DEACTIVATED, by checking the author's status. `isHidden` stays reserved for admin moderation, so reactivating an account never un-hides content an admin hid. Comments and reviews stay visible with the author shown as "Deleted user".
- **Owner:** Members 7, 8 (with Member 2)
- **Status:** proposed

## Skeleton and seed (Phase 2)

### A-51: How passwords are hashed
- **Sources:** ACC-01, GEN-13, ACC-18
- **Ambiguity:** GEN-13 requires salted hashes but no algorithm. The seed has to create accounts before Member 2's auth exists, and both must agree or seeded accounts can't log in.
- **Interpretation:** bcrypt (the pure-JS `bcryptjs` package, so there's no native build on Windows) with cost 12, through the shared `hashPassword()` and `verifyPassword()` in `backend/src/common/security/password.ts`. The ACC-01 rule (8+ characters, a letter and a digit) is exported from the same file. Member 2's auth uses these helpers.
- **Owner:** Member 1 (helper), Member 2
- **Status:** proposed

### A-52: Demo data created by the seed
- **Sources:** ACC-18, GEN-12, PDF §5.1
- **Ambiguity:** the work plan asks for seeded admins, demo moderators, users, flights, hotels and rooms, without saying what they contain or how a shared database is re-seeded safely.
- **Interpretation:**
  - The demo providers, addresses and people are **fictional**, so no real brand is used.
  - Demo emails use the reserved `.test` domain, and all demo accounts share the password from `SEED_PASSWORD`, which is never committed.
  - There are flights every day for the next 60 days, and rooms are bookable for the next 180 days.
  - The seed is upsert-only and never deletes. A rerun only adds what's missing (new flight days, extended availability) and never resets existing documents, seat counters or passwords.
  - No bookings are seeded: they must go through the real hold and payment flow.
- **Owner:** Member 1
- **Status:** proposed

## Shared services (Phase 3)

### A-53: How shared code reads the logged-in user
- **Sources:** GEN-01, ACC-04, ACC-11, ACC-19
- **Ambiguity:** the notification endpoints need the logged-in user, but login and guards are Member 2's work (due Tue 3 Nov). Shared code needs to know where the user will be.
- **Interpretation:**
  - Member 2's JwtAuthGuard puts an `AuthUser { id, email, role, moderatorAssignment? }` (`backend/src/common/auth/auth-user.ts`) on `request.user`. Every module reads the user only through it.
  - Until the guard is merged, endpoints that need a user answer 401 `UNAUTHORIZED`. Member 1 doesn't build any auth.
  - Tests may set `request.user` through the test-only `fakeAuth` option of `createTestApp`.
- **Owner:** Member 1 (contract), Member 2 (to confirm the field names)
- **Status:** proposed

### A-54: Exchange-rate details
- **Sources:** ITN-18, A-07, A-28
- **Ambiguity:** "fetched once per day" doesn't say which day, base or currencies, and the key handling isn't specified.
- **Interpretation:**
  - One call per UTC day fetches USD-based rates for the other 6 supported currencies. Every other pair is a cross rate through USD, rounded to cents (A-42).
  - The cache is keyed by the provider's rate date.
  - The API key is sent in the `Authorization: Bearer` header, never in the URL, and requests time out after 5 seconds.
  - Converting amounts that are already in the target currency needs no rates.
- **Owner:** Member 1, Member 7
- **Status:** proposed

### A-55: Stored image files
- **Sources:** GEN-08, A-13
- **Ambiguity:** file naming, the URL form and deletion aren't specified.
- **Interpretation:**
  - Each image is saved as `<random UUID>.jpg|png`, so the user's file name never becomes a path.
  - Files live in `UPLOAD_DIR` (default `backend/uploads/`) and are served at `/uploads/<file>`, outside `/api`, readable cross-origin for the frontend.
  - The stored `url` is that relative path.
  - Removing an image from its document also deletes the file. The type check uses both the declared MIME type and the file's first bytes.
- **Owner:** Member 1, Members 3, 5, 7, 8
- **Status:** proposed

### A-56: Private itinerary operations are restricted to travellers
- **Sources:** ITN-01, ITN-21, ACC-01
- **Ambiguity:** Which roles may access private itinerary, activity, budget and transport-cost operations?
- **Interpretation:**
  - Itineraries represent personal trip plans authored by end-users.
  - Platform administrators and airline/hotel moderators perform moderation and administrative duties (GEN-10), not end-user trip planning.
  - Every private itinerary, activity, budget and transport-cost route requires role `USER` via `@Roles(Role.USER)`. The shared authentication guard returns `401` to unauthenticated requests; authenticated users with another role receive `403 ROLE_NOT_ALLOWED` from the role guard.
  - Public itinerary search and public itinerary details remain accessible without a role. Cloning an itinerary is a private, traveller-only operation.
- **Owner:** Member 7
- **Status:** proposed

## Official update (2026-11-03)

### A-57: The instructors' 2026-11-03 update of the description, the Excel and the reference datasets
- **Sources:** `docs/requirements/Software_Project.pdf`, `Final_ SP1_Reviewed_Requirements.xlsx` and `Mock Data.xlsx`, all replaced on 2026-11-03
- **What changed:**
  - **Reference datasets:**
    - `Airports.csv` has a new `time_zone` column. The 7 existing airports keep their IDs and match A-01.
    - New rows: city `frankfurt` (Frankfurt, DE), airport `FRA` (Frankfurt Airport, Europe/Berlin), attraction `att-8` (Römerberg, frankfurt).
    - Countries are unchanged. The totals are now 8 countries, 8 cities, 8 airports, 8 attractions and 7 currencies.
  - **Requirements Excel:**
    - The same 115 IDs (104 mandatory, 11 bonus), and no requirement text changed apart from IDs.
    - Every NEW-xx dependency is replaced with a real ID, and ITN-18's text now says PAY-04 instead of NEW-04 (A-03).
  - **Project PDF:**
    - A note says the changes are highlighted.
    - §5.1 says each airport includes its IANA time zone, and the supported currencies are the Countries.csv currency codes (A-01, A-07).
    - §8.1 drops ACC-03 and labels `/auth/me` ACC-04, ACC-19.
    - §8.2 adds `PATCH /api/admin/providers/:type/:id/deactivate` and `/reactivate` (ACC-15) with a paragraph on their effect (A-19).
    - §8.3 labels `/airports` FLT-02. §8.5 labels policies HTL-09, HTL-10. §8.8 labels `/itineraries/:id/hotels` ITN-25. §8.9 drops BLG-11 (A-04).
    - Everything else is the same text, reflowed across pages.
- **Interpretation:**
  - The seed reads airport time zones from the official file (A-01), and each city takes its airport's zone (A-02).
  - Reference data is refreshed with `$set` on every run, so the shared database gets the new rows and the official values. Demo data still uses `$setOnInsert`, and nothing is ever deleted.
  - Two demo routes, SPX401 CAI→FRA and SPX402 FRA→CAI, use the new airport. They are new flight numbers, so existing flights are untouched.
  - A-12 is superseded. The work plan's "the mock data has none" (W-03) is out of date; see the note under the work plan section.
- **Owner:** Member 1
- **Status:** confirmed (Team Leader, 2026-11-06)

### A-58: Member 3 cabin inventory adapter is not yet implemented
- **Sources:** `docs/contracts/cabin-inventory.md`, Member 4 implementation plan
- **Gap:** the draft contract requires Member 4 to call an exported `CabinInventoryService` for `hold`, `confirm`, `release` and `cancelBooked`, but no such service or agreed code-level export currently exists in `backend/src/flights/`.
- **Working interpretation:** Member 4 will not update `Flight.cabins` directly and will not create a duplicate inventory implementation. The flight-bookings implementation is blocked until Member 3 exports the agreed adapter with the contract's method names and optional `ClientSession`.
- **Owner:** Member 3 with Member 4
- **Status:** proposed; confirm before implementation

### A-59: Member 6 payment adapter is not yet implemented
- **Sources:** `docs/contracts/booking-states.md`, Member 4 implementation plan
- **Gap:** the draft payment contract defines `BookingPaymentAdapter`, but no code-level interface or payment adapter registration currently exists in `backend/src/payments/`.
- **Working interpretation:** Member 4 will keep the payment integration behind a module-local adapter port and will not confirm bookings, create refunds, or fake payment callbacks. The integration step is blocked until Member 6 provides the agreed adapter contract and registration mechanism.
- **Owner:** Member 6 with Member 4
- **Status:** proposed; confirm before implementation

### A-60: Extra-bag fees are charged once per booking
- **Sources:** FLT-19, FLT-12, `backend/src/flight-bookings/rules.ts`
- **Ambiguity:** FLT-19 requires baggage fees but does not explicitly say whether an extra bag on a round trip is charged once or once for each segment.
- **Working interpretation:** an extra bag is charged once per booking. `calculateFlightPricing` computes fare per segment but calculates `baggageTotal` outside that segment loop, so the return segment does not duplicate the baggage charge. This interpretation needs confirmation for round trips.
- **Owner:** Member 4 with Member 6
- **Status:** proposed; confirm before implementation

---

## Updates needed in docs/team-work-plan.pdf

Exact changes for the Team Leader to make to the work plan so it matches the Excel. Each item gives the section, what the PDF says now and what it should say.

**Status: applied (2026-10-30).** Work plan v2 (`docs/team-work-plan.pdf`, commit 9de32e2) applies every item below. The table is kept as the record of what changed from v1.

**Superseded (2026-11-03):** W-03 made the work plan say the seed adds "an IANA time zone per airport and city (the mock data has none; A-01, A-02)". Since the 2026-11-03 update, the official `Airports.csv` has a `time_zone` column: the seed takes airport zones from it and derives city zones from the airports (A-01, A-02, A-57). The work plan PDF isn't edited in the repo; read that phrase as "airport zones come from the official data".

| # | Section | Current text in the PDF | Change to |
|---|---|---|---|
| W-01 | Member 1, "Endpoints you own" | Requirement column: "In-app notifications (GEN, see Excel)" (twice) | "GEN-01" for `GET /api/notifications` and `PATCH /api/notifications/:id/read` (the list also returns the unread count). |
| W-02 | Member 1, "What you build" | No requirement IDs for the foundation items | Add: ACC-18 and GEN-12 (seed admins, reference data, supported currencies); GEN-02, GEN-05 and GEN-13 (global validation, error shape, page size 10); GEN-07 (AuditLogService); GEN-08 (upload validation); ITN-18 (ExchangeRatesService). |
| W-03 | Member 1, item 6 "Seed script" | "Reference datasets with their original IDs" | Add: "plus an IANA time zone per airport and city (the mock data has none; A-01, A-02) and the supported currency list (A-07)". |
| W-04 | Member 1, item 8 "Shared services" | "clear errors for an invalid currency, a missing rate, or the API being down" | "rates fetched at most once per day and cached in the DB; if the API is down, use the last cached rates (ITN-18); error only for an invalid currency, a missing rate, or the API down with no cache (A-28)". |
| W-05 | Member 1 (new item) | (none) | Add read-only `GET /api/countries`, `GET /api/cities`, `GET /api/currencies`, `GET /api/attractions` (A-40, A-11), needed by ITN-01, ITN-05, ACC-09 and HTL-01. |
| W-06 | Member 1, "Don't build" | "Cloud deployment and email notifications are bonuses" | "Cloud deployment and GEN-01-B (email notifications) are bonuses". |
| W-07 | Member 2, endpoint table | `POST /api/auth/register`: "ACC-01, ACC-03" | "ACC-01" (ACC-03 isn't in the Excel). |
| W-08 | Member 2, endpoint table | `GET /api/auth/me` and `GET /api/users/me`: "ACC-04, ACC-11" / "ACC-11" | `/auth/me` → "ACC-04, ACC-19"; `/users/me` → "ACC-09". ACC-11 (the ownership rule) is listed as a rule instead. |
| W-09 | Member 2, endpoints | 15 endpoints; none for refresh or provider status | Add `POST /api/auth/refresh` (ACC-06, ACC-19; A-15) and `PATCH /api/admin/providers/:type/:id/deactivate` and `/reactivate` (ACC-15; A-19). The endpoint count becomes 18. |
| W-10 | Member 2, "Rules you must get right" | "Failed-login lockout and session expiry use the limits in the Excel" | "Lockout: 5 consecutive failures lock the account for 15 min (ACC-05). Session: expires after 30 min without an authenticated request; logout revokes the refresh token (ACC-06)." Also add: "ACC-07a and ACC-13 temporary passwords must be changed at the next login (A-17)". |
| W-11 | Member 2, scope | ACC-10, ACC-18, ACC-19 not listed | Add ACC-10 (401 for guests on restricted actions), ACC-19 (httpOnly Secure SameSite access and refresh cookies) and ACC-11 (ownership guard helper). ACC-18 goes to Member 1's seed. |
| W-12 | Member 2, "Don't build" | "ACC-02 email verification and ACC-07 email-based forgot/reset password" | Add "BON-01 admin analytics dashboard". |
| W-13 | Member 3, scope | FLT-02, FLT-30, GEN-06 not listed | Add FLT-02 (airports list, read-only, IANA time zone), FLT-30 (Scheduled, Cancelled or Departed; only Scheduled is searchable, editable or bookable) and GEN-06 (local times in responses). |
| W-14 | Member 3, endpoints | No logo upload | Add `POST /api/airlines/:id/logo` (FLT-01, GEN-08: 1 logo per airline). |
| W-15 | Member 3 / Member 4 | FLT-12 only under Member 3 | FLT-12(a) search and (c) cabin filter → Member 3. FLT-12(a) round-trip booking as one booking and (b) passenger types (adult 12+, child 2-11, infant < 2 at 10% with no seat, ≥ 1 adult, infants ≤ adults) → Member 4. |
| W-16 | Member 4, item 4 "States" | "held, pending payment, confirmed, expired, cancelled" | "Pending Payment, Confirmed, Completed, Expired, Cancelled (GEN-11). A hold is a Pending Payment booking with a 10-minute expiry; there is no separate 'held' state (A-05). Confirmed → Completed after the last segment arrives (A-08)." |
| W-17 | Member 4, item 2 "Hold expiry" | "duration from the Excel" | "10 minutes (FLT-22)". |
| W-18 | Member 4, item 5 | "E-ticket for confirmed bookings only." | "E-ticket as a downloadable PDF (FLT-23) for confirmed bookings only." |
| W-19 | Member 4, "Don't build" | "FLT-27 change flight and FLT-28 seat selection." | No change. |
| W-20 | Member 5, endpoint table | `GET /api/itineraries/:id/hotels`: "ITN-09" | "ITN-25". ITN-09 (day/city grouping) moves to Member 7 (A-04). |
| W-21 | Member 5, endpoint table | `PUT /api/hotels/:id/policies`: "HTL-08, HTL-10" (PDF §8.5) | "HTL-09, HTL-10". HTL-09 (check-in and check-out times) is added to Member 5's scope. |
| W-22 | Member 5, endpoints | No hotel photo upload | Add `POST /api/hotels/:id/images` and `DELETE /api/hotels/:id/images/:imageId` (HTL-01, GEN-08: ≤ 5 photos per hotel). |
| W-23 | Member 5, item 3 | "open date ranges, blocked dates and price changes, per the Excel" | "bookable date ranges (HTL-04), blocked ranges (HTL-06) and room price edits (HTL-05); there is no per-date pricing (A-27)". |
| W-24 | Member 5, rules | "Deleting or blocking a room that has future confirmed bookings must be refused (or handled exactly as the Excel says)" | "Blocking or deactivating is refused if it overlaps any Confirmed or Pending Payment reservation. Deleting is allowed only for rooms that have never been reserved (HTL-06, A-25)." |
| W-25 | Member 5, rules | "rating within the allowed range" | "rating 1-5, optional review ≤ 1000 characters, one per Completed reservation (HTL-23)". |
| W-26 | Member 5 (or 7), "Don't build" | "HTL-26 hotel moderator replies to reviews." | Add "BON-02 favourites (hotels and public itineraries)". |
| W-27 | Member 6, scope | HTL-17, GEN-11, PAY-04 not listed | Add HTL-17 (confirm the reservation and all its rooms after payment, with reference and notification), GEN-11 (the booking lifecycle in the payment contract) and PAY-04 (single platform currency; A-06). |
| W-28 | Member 6, item 6/7 | (no refund states; nothing on expiry) | Add "refund status Pending, Refunded or Failed (PAY-03); when a hold expires, cancel the PaymentIntent (PAY-01)". |
| W-29 | Member 7, endpoint table | ITN-09 not listed | Add ITN-09 (every day needs a city; consecutive same-city days are grouped with a day count and budget subtotal) to `GET /api/itineraries/:id` and `budget-summary`. |
| W-30 | Member 7, rules | "Currency errors are handled clearly: invalid currency code, no rate available, FXRatesAPI failing." | "…FXRatesAPI failing falls back to the last cached rates (ITN-18); error only when there is no cache (A-28)." Add: "max 60 days (ITN-05); title ≤ 100 characters (ITN-01)". |
| W-31 | Member 8, endpoint table | `GET /api/posts`: "BLG-02, BLG-09, BLG-11"; `GET /api/tags/:tag/posts`: "BLG-08, BLG-11" | `GET /api/posts` → "BLG-02, BLG-09"; `GET /api/tags/:tag/posts` → "BLG-08". BLG-11 isn't in the Excel. `POST /api/reports` ("GEN-09 (path agreed with team)") can now state its path as final. |
| W-32 | Member 8, item 6 | "posts, comments, and possibly reviews and public itineraries" | "posts, comments, reviews and itineraries (GEN-09)". |
| W-33 | Member 8, endpoints | Only `DELETE /api/admin/content/:type/:id` | Add `PATCH /api/admin/content/:type/:id/hide` (GEN-10: "hide … any post, comment, review or itinerary directly"; A-32). |
| W-34 | §3 "Agreements" | "Booking states + payment interface" | Add "booking states as defined by GEN-11 (A-05)". |
| W-35 | Header note | "Requirement IDs here come from the project PDF" | "Requirement IDs follow the Excel. See docs/requirements/traceability.md for the full mapping and assumptions.md W-01 to W-35." |

### A-400: Flight booking list response shape
- **Sources:** FLT-25, GEN-05, A-36, `backend/src/flight-bookings/dto/flight-booking.dto.ts`
- **Ambiguity:** the requirements specify Upcoming, Past and Cancelled groups but do not define whether the API returns separate arrays or the shared pagination envelope.
- **Interpretation:** `GET /api/flight-bookings` returns the shared pagination envelope. Each item includes a computed `group` value (`UPCOMING`, `PAST` or `CANCELLED`); the optional `group` query filters the result. `status=EXPIRED` is the explicit exception for retrieving expired bookings.
- **Owner:** Member 4
- **Status:** proposed

### A-401: Flight booking list pagination semantics
- **Sources:** FLT-25, GEN-05, A-36, `backend/src/flight-bookings/flight-bookings.service.ts`
- **Ambiguity:** it is not stated whether pagination applies globally or independently inside each booking group.
- **Interpretation:** pagination is applied globally to the eligible owner bookings before computed group labels are returned. Groups are not independently paginated.
- **Owner:** Member 4
- **Status:** proposed

### A-402: Flight booking detail projection
- **Sources:** FLT-21, ACC-11, `backend/src/flight-bookings/flight-bookings.service.ts`
- **Ambiguity:** FLT-21 requires a booking summary but does not define whether sensitive stored fields should be returned to the owner.
- **Interpretation:** `GET /api/flight-bookings/:id` returns the owner-facing summary containing flight segments, passengers, baggage, pricing, status, reference and relevant dates. Passenger document numbers, policy snapshots, policy acceptance and payment internals are omitted.
- **Owner:** Member 4
- **Status:** proposed; confirm before implementation

### A-200: Authentication implementation details
- **Sources:** ACC-01, ACC-05, ACC-06, ACC-08, ACC-19; A-15 to A-18, A-51, A-53
- **Interpretation:** access JWTs last 15 minutes; refresh cookies are browser-session cookies, rotated atomically and governed by the server-side sliding 30-minute idle expiry. Concurrent refreshes must be serialized by the client. Signing keys are separate and at least 32 bytes. Logout is idempotent and can revoke with a refresh cookie when the access cookie has expired. Password change/reset revokes all devices. A new password must differ from the old one, and password inputs are capped at 72 UTF-8 bytes because of bcrypt's input boundary. Lockout uses HTTP 423 and includes remaining seconds in its message.
- **Owner:** Member 2 (Ziad Abdou)
- **Status:** proposed working interpretation; implementation and tests on member-2, leader review pending

### A-201: Administration and account-deactivation details
- **Sources:** ACC-07a, ACC-12, ACC-14 to ACC-17, GEN-07; A-18, A-19, A-50
- **Interpretation:** self-deactivation requires a true confirm boolean. Account suspend/reactivate/reset endpoints manage users/moderators, not seeded admins. ACC-17 from/to filter travel start (flight first departure or hotel check-in), inclusively; both types are combined before pagination. Admin status changes, session revocation, audit and relevant notifications use one transaction. The provider-owned setActive methods accept an optional transaction session without changing the existing two-argument contract. Existing string/ObjectId references are handled when checking bookings and deactivated itinerary authors, without changing Atlas data or moderation flags.
- **Owner:** Member 2 (Ziad Abdou), with provider/content owners
- **Status:** proposed working interpretation; Ziad authorized the integration fixes, owner/leader review pending

### A-300: Airports lock only on active bookings
- **Sources:** FLT-05, FLT-22, GEN-11
- **Interpretation:** "Airports are locked once the flight has any booking" is applied to bookings that hold or own seats: PENDING_PAYMENT and CONFIRMED. EXPIRED and CANCELLED bookings released their seats and no passenger depends on the route, so they do not lock. Times can still be edited while locked, and a time change notifies passengers with CONFIRMED bookings only.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented in FlightsService.update with e2e tests, leader review pending

### A-301: A cabin keeps at least one seat
- **Sources:** FLT-04, FLT-05
- **Interpretation:** FLT-04 requires a seat count above 0, so FLT-05 may lower seatsTotal only down to max(1, held + booked). Lowering to 0 is refused with 409 SEATS_BELOW_BOOKED. A cabin cannot be removed once added.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented in CabinInventoryService.changeCapacity with tests

### A-302: Empty cancellation tier list means 0% refund
- **Sources:** FLT-09, FLT-26
- **Interpretation:** PUT /api/airlines/:id/cancellation-policy accepts an empty tiers list, which means no refund for user cancellations. Tiers are stored with the highest daysBefore first, and each daysBefore must be unique (400 DUPLICATE_TIER_THRESHOLD). A new PUT replaces the whole list.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented with e2e tests

### A-303: Flight airline comes from the moderator assignment
- **Sources:** FLT-01, FLT-03, ACC-13
- **Interpretation:** POST /api/flights does not accept an airlineId. The flight is created for the airline the logged-in moderator is assigned to. A deactivated airline cannot create flights (409 AIRLINE_INACTIVE). Departure and arrival are entered as local airport times (YYYY-MM-DDTHH:mm), stored in UTC, and departureLocalDate is stored for search and the duplicate-flight rule.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented with e2e tests

### A-304: Booking snapshots are not rewritten on a schedule change
- **Sources:** FLT-05, FLT-23, FLT-25
- **Interpretation:** Bookings copy departureAt and arrivalAt into their segments. When a moderator changes times, Member 3 notifies passengers but does not write to the flight_bookings collection. Member 4 decides whether e-tickets read the live flight or the snapshot.
- **Owner:** Member 3 (Mohamed Sayed), with Member 4
- **Status:** open question for Member 4
### A-305: Flight details show every status, with a bookable flag
- **Sources:** FLT-17, FLT-30, ACC-15
- **Interpretation:** GET /api/flights/:id is public and also returns Cancelled and Departed flights, because existing bookings and e-tickets link to them. The response carries `bookable`, which is true only for a Scheduled flight of an active airline whose departure is in the future. Only seatsRemaining and seatsTotal are public; held and booked counters are not exposed. Search (FLT-11) still returns Scheduled flights of active airlines only.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented with e2e tests
### A-306: A new airline logo replaces the old one
- **Sources:** FLT-01, GEN-08
- **Interpretation:** an airline has at most one logo. POST /api/airlines/:id/logo (field "image", JPG or PNG, max 5 MB) replaces the existing logo and deletes the old file from disk, instead of answering 409 IMAGE_LIMIT_REACHED. A rejected upload (wrong type, too large, missing) keeps the previous logo. Only the assigned airline moderator can upload.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented with e2e tests
### A-307: Round-trip search returns two lists
- **Sources:** FLT-11, FLT-12(a)
- **Interpretation:** GET /api/flights/search with a returnDate answers with `tripType`, an `outbound` page and a `return` page (return flights run to-from on the return date). The traveler picks one flight and one cabin from each list, and Member 4 creates one booking with two segments. Dates are the local date at each leg's departure airport. A return date before the departure date is a 400. A leg with no flights is an empty list. The two lists are independent: with the same departure and return date, a listed return flight may leave before the outbound one lands, so the pair must be sensible when Member 4 books it.
- **Owner:** Member 3 (Mohamed Sayed), with Member 4
- **Status:** proposed working interpretation; implemented with e2e tests

### A-308: Search pricing, seats and filters
- **Sources:** FLT-11, FLT-12(b)(c), FLT-15, FLT-30
- **Interpretation:** a flight qualifies when it is SCHEDULED, departs in the future, belongs to an active airline and has a cabin with seatsAvailable >= adults + children (infants take no seat). A cabin's total is (adults + children) x price + infants x roundMoney(10% of price), rounded again at the end (A-42: every percentage result is rounded first, exactly like Member 4's calculateFlightPricing). Example: fare 33.33, 2 adults, 2 infants gives 73.32. There is no maximum number of passengers. minPrice, maxPrice (inclusive, 400 if min > max) and the price sort use that whole-party total. Each flight is listed with its qualifying cabins, cheapest first, and `fromPrice` is the cheapest. Search uses the shared ListQueryDto (page, limit): sort is price, duration or departure with a - prefix for descending (default departure), and anything else is 400 INVALID_SORT. The list is sorted in memory because the price is computed.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; infant rounding now matches Member 4's booking total (leader review 2)

### A-403: Flight hold request segments
- **Sources:** FLT-12, FLT-22, `backend/src/flight-bookings/dto/flight-booking.dto.ts:57`, `backend/src/flight-bookings/flight-bookings.service.ts:41`
- **Interpretation:** the hold request contains exactly one `OUTBOUND` segment for `ONE_WAY`, or exactly two segments in `[OUTBOUND, RETURN]` order for `ROUND_TRIP`. The service enforces the exact count and assigns the stored directions from that order.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-22 implementation

### A-404: Preliminary price at hold time
- **Sources:** A-20, A-42, `backend/src/flight-bookings/rules.ts:109`, `backend/src/flight-bookings/flight-bookings.service.ts:93`
- **Interpretation:** because passenger details and baggage are supplied at `POST /api/flight-bookings` (FLT-19), the hold stores a preliminary USD price calculated from the passenger counts and zero extra bags. `baggageTotal: 0` is not final; the details step recomputes pricing from the real passengers and bags.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-22 implementation

### A-405: Flight hold response
- **Sources:** FLT-22, `backend/src/flight-bookings/dto/flight-booking.dto.ts:216`
- **Interpretation:** `POST /api/flight-bookings/hold` returns the booking id, `PENDING_PAYMENT` status, trip type, segment snapshots, passenger counts, seat count, preliminary pricing and `expiresAt`. It does not return passenger details, policy acceptance or a payment intent.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-22 implementation

### A-406: Airline validation errors during a hold
- **Sources:** A-19, FLT-22, `backend/src/flights/flights.service.ts:36`, `backend/src/flight-bookings/flight-bookings.service.ts:58`
- **Interpretation:** a missing airline returns `404 AIRLINE_NOT_FOUND`; an inactive airline returns `409 AIRLINE_INACTIVE`. Inventory failures continue to expose the exact `CabinInventoryService` status and code.
- **Owner:** Member 4 (Mohamed Nasr), with Member 3
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-22 implementation

### A-407: Winner-only hold expiry
- **Sources:** FLT-22, GEN-11, `docs/contracts/cabin-inventory.md`, `backend/src/flight-bookings/flight-bookings.service.ts:154`
- **Interpretation:** stale expiry uses one conditional update filtered by `PENDING_PAYMENT` and `expiresAt <= now`. Only the caller that changes the booking to `EXPIRED` releases its segments, and the state change plus releases run in one transaction. Concurrent requests and the scheduled job therefore cannot release the same hold twice.
- **Owner:** Member 4 (Mohamed Nasr), with Member 3
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-22 implementation

### A-408: Passenger-details replacement
- **Sources:** FLT-19, FLT-21, A-20, `backend/src/flight-bookings/flight-bookings.controller.ts`
- **Interpretation:** while a flight booking remains payable, `POST /api/flight-bookings` may be called again with the booking ID in the body. Each successful request replaces the stored passenger list and recalculates baggage and total from the immutable hold fare snapshot.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-19 implementation

### A-409: Round-trip baggage limits
- **Sources:** FLT-08, FLT-19, A-60, `backend/src/flight-bookings/schemas/flight-booking.schema.ts`
- **Interpretation:** for a round trip, every extra bag must be at or below every segment cabin's stored `maxBagKg`. The airline's stored `maxExtraBags` applies per passenger across the whole booking. Extra-bag charges are applied once per booking, not once per segment.
- **Owner:** Member 4 (Mohamed Nasr), with Member 3
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-19 implementation

### A-410: Future passenger date of birth
- **Sources:** FLT-19, FLT-12(b), A-21, `backend/src/flight-bookings/rules.ts`
- **Interpretation:** a passenger date of birth is invalid when its UTC calendar date is after today's UTC calendar date. A date of birth equal to today is valid. Passenger type is still validated against the outbound local departure date under A-21.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-19 implementation

### A-411: Flight booking completion job timing
- **Sources:** GEN-11, A-08, `backend/src/flight-bookings/flight-booking-completion.job.ts`
- **Interpretation:** the completion job runs every 10 minutes and uses UTC `lastArrivalAt <= now`. It conditionally transitions only `CONFIRMED` bookings to `COMPLETED`, sets `completedAt`, and never mutates inventory.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for GEN-11 implementation

### A-412: Round-trip segment sanity checks
- **Sources:** FLT-12(a), FLT-22, `backend/src/flight-bookings/rules.ts`
- **Interpretation:** before any seat hold, a round trip must use different flights, the return must depart at or after outbound arrival, and its route must reverse the outbound route. Violations return `400` with `RETURN_SAME_FLIGHT`, `RETURN_BEFORE_OUTBOUND`, or `RETURN_NOT_REVERSE_ROUTE`.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-22 implementation

### A-413: Mixed-airline round-trip policy source
- **Sources:** FLT-08, FLT-12(a), FLT-19, A-60, `backend/src/flight-bookings/flight-bookings.service.ts`
- **Interpretation:** when round-trip segments use different airlines, the outbound airline supplies the extra-bag price, per-passenger maximum extra bags, and cancellation tiers. Each segment cabin's stored `maxBagKg` still applies to every extra bag.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-19/FLT-22 implementation

### A-800: Who writes blog posts, and how images are attached
- **Sources:** BLG-01 (actor "Registered User"), BLG-10, GEN-08, A-56
- **Interpretation:** creating, editing and deleting posts and listing "my posts" is for accounts with role `USER`. Admins and moderators get `403 ROLE_NOT_ALLOWED`; admins act on posts only through the moderation endpoints (GEN-10). `POST /api/posts` takes JSON only; the optional images of BLG-01 are added afterwards with `POST /api/posts/:id/images` (BLG-10), because one request can't be both JSON with validation and a multipart upload.
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-801: Post excerpt in lists and search
- **Sources:** BLG-02, BLG-09 ("title, author, date and excerpt")
- **Interpretation:** the excerpt is the first 200 characters of the body, cut back to the last space when that is past the middle, with "…" added when the body was shortened. Lists don't return the full body; the post page does.
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-802: Publishing, unpublishing and the post date
- **Sources:** BLG-01, BLG-02, BLG-03, BLG-04
- **Interpretation:** the author can publish a draft and can also move a published post back to `DRAFT` (it then disappears from public lists and its page answers 404 to others). `publishedAt` is set the first time a post is published and kept on later republishing; it is the date shown on the post. Other users who can see a post but try to edit or delete it get `403 NOT_POST_AUTHOR`; for a post they can't see (a draft or hidden post), they get `404 POST_NOT_FOUND`, so drafts stay invisible (ACC-11).
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-803: Comments, likes and their counters
- **Sources:** BLG-05, BLG-06, BLG-07, BLG-09, GEN-10
- **Interpretation:** commenting and liking are for role `USER` (as A-800). Both need a published, visible post: a post the user can't see is `404`, the author's own draft or hidden post is `409 POST_NOT_PUBLISHED`. A second like is `409 ALREADY_LIKED`; removing a like you don't have is `404 LIKE_NOT_FOUND`. A post's `commentCount` counts its visible comments, so hiding a comment lowers it and unhiding raises it again; `interactionScore` is always `likeCount + commentCount`. The post author can't edit or delete other people's comments on their post (BLG-07 says "their own"); admins remove comments through moderation (GEN-10).
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-804: Keyword search
- **Sources:** BLG-09, GEN-04
- **Interpretation:** search is `GET /api/posts?q=<keyword>` (the endpoint list puts BLG-09 on `GET /api/posts`). The keyword is matched literally, case-insensitively and as part of a word in the title, any tag, or the author's name (active authors only). It can be combined with `tag`. Without an explicit `sort`, results are ordered by `interactionScore` (likes + comments) descending, then `publishedAt` descending. "No results" is a normal `200` page with `items: []` and `total: 0` (GEN-04); the client shows the message.
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-805: Author page contents
- **Sources:** BLG-12, ITN-20, A-50
- **Interpretation:** `GET /api/authors/:id` exists for active and suspended travellers (role `USER`); deactivated accounts, admins and moderators get `404 AUTHOR_NOT_FOUND`. The join date is the account's `createdAt`. Published posts are paginated with `page` and `limit`; public itineraries (PUBLIC and not hidden, read-only from Member 7's collection) are listed newest first, at most 50.
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-414: Flight booking local-time fallback
- **Sources:** GEN-06, A-01, A-57, `backend/src/common/time.ts`, Member 4 decision on 2026-11-12
- **Interpretation:** booking hold, detail and list responses retain UTC datetimes and add local wall-clock fields formatted as `YYYY-MM-DDTHH:mm`. The local field is `null` and a warning names the airport code when its read-only reference record is missing or has no valid IANA zone; the response does not fall back to UTC or fail as a whole.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for GEN-06 implementation

### A-415: Airline moderator passenger data
- **Sources:** FLT-29, `backend/src/flight-bookings/schemas/flight-booking.schema.ts`, Member 4 decision on 2026-11-12
- **Interpretation:** FLT-29 moderator views and CSV export include passenger names, type, cabin, seat count and booking status, but never include `documentNumber`. Completed bookings are included with Confirmed and Cancelled bookings.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-29 implementation

### A-416: Airline moderator flight-booking view scope and inventory display
- **Sources:** FLT-29, `docs/contracts/auth.md`, `backend/src/flight-bookings/flight-bookings.service.ts`
- **Interpretation:** FLT-29 views and CSV export are available only to the airline moderator assigned to the flight's airline; admins and all other roles receive 403 because admin access is explicit through the auth contract, not automatic. An unknown flight returns 404. Only CONFIRMED, CANCELLED and COMPLETED bookings are listed; PENDING_PAYMENT and EXPIRED bookings are excluded, and the CSV never includes date of birth. `seatsRemaining` per cabin is read-only from the flight's `seatsAvailable` values.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** proposed working interpretation; confirmed by Member 4 for FLT-29 implementation

### A-806: Reports and moderation rules
- **Sources:** GEN-09, GEN-10, GEN-07, A-32, A-33, docs/contracts/content-moderation.md
- **Interpretation:**
  - Reporting (`POST /api/reports`) is for role `USER`. You can report only content you can see (otherwise `404 CONTENT_NOT_FOUND`) and not your own (`400 CANNOT_REPORT_OWN_CONTENT`). A second report on the same item is `409 ALREADY_REPORTED`; the unique index makes this hold under concurrent requests.
  - `GET /api/admin/reports` shows `OPEN` reports by default (the queue); `?status=` shows the others.
  - A report can be resolved once (`409 REPORT_ALREADY_RESOLVED`). `DISMISS` closes that report only. `HIDE` and `DELETE` act on the content and close every open report about it, as do the direct hide and delete endpoints. Unhiding doesn't reopen reports.
  - When an author deletes their own post or comment, open reports about it (and about a deleted post's comments) are closed as `CONTENT_DELETED` with no `resolvedBy`, so the queue never points at missing content.
  - Every admin action writes one audit entry (A-33): `REPORT_DISMISSED`, `CONTENT_HIDDEN`, `CONTENT_UNHIDDEN` or `CONTENT_DELETED`, with the report id, note and number of reports closed. No notification is sent; A-34 doesn't list moderation events.
  - Hiding or unhiding something already in that state (a repeat click, or two admins at the same moment) changes nothing and writes no audit entry, unless it still closed open reports. The response says so with `changed: false`. The flag is set with a conditional update, so of several simultaneous requests exactly one has `changed: true` (added after the PR #21 review).
  - Until Members 5 and 7 register handlers for `REVIEW` and `ITINERARY` (contract §5), those types answer `501 CONTENT_TYPE_NOT_AVAILABLE`.
- **Owner:** Member 8
- **Status:** proposed working interpretation

### A-417: Flight cancellation refund confirmation
- **Sources:** FLT-26, FLT-09, PAY-03, `backend/src/flight-bookings/flight-bookings.controller.ts`
- **Interpretation:** `POST /api/flight-bookings/:id/cancel` accepts `confirm: false` to return the current refund quote without changing the booking. To confirm, the client repeats the request with `confirm: true`, `expectedRefundAmount` and `expectedRefundPercent` from that quote. The server recalculates from the stored policy snapshot and current time; if either value changed, it returns `409 REFUND_QUOTE_CHANGED` with the current quote and makes no change. A matching quote is cancelled atomically with seat release and refund-record creation.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** confirmed by Member 4 for FLT-26 implementation

### A-500: Hotel details for a deactivated hotel
- **Sources:** HTL-02, ACC-15, A-19, docs/contracts/provider-status.md §3
- **Ambiguity:** ACC-15 hides a deactivated hotel from search, but doesn't say whether its details page (`GET /api/hotels/:id`) is still public. The contract says admin views still list it.
- **Interpretation:** for guests and users, a deactivated hotel answers `404 HOTEL_NOT_FOUND`, the same as a missing hotel. Admins and the moderator assigned to that hotel still get it, with `isActive: false`, so they can manage it. The details page lists only active rooms, except for admins and the hotel's moderator, who also see deactivated rooms (HTL-06).
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-501: Who edits a hotel, and what a hotel is created with
- **Sources:** HTL-01, HTL-09, HTL-10, ACC-13
- **Ambiguity:** HTL-01 says an admin creates the profile and the hotel moderator edits it. It doesn't say whether admins can also edit, or which policies a new hotel has.
- **Interpretation:**
  - Only an admin creates a hotel (`POST /api/hotels`). Only the moderator assigned to that hotel edits its profile, photos, policies and rooms; admins get 403, like airlines (Member 3).
  - A new hotel has check-in 14:00, check-out 12:00 and no refund tiers (no refund) until its moderator sets the policies with `PUT /api/hotels/:id/policies`.
  - City and country must exist in the reference data, and the city must be in that country (400 `INVALID_LOCATION`).
  - Amenities are free text, max 50, de-duplicated without regard to case.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-502: Touching availability ranges are merged
- **Sources:** HTL-04, HTL-11, HTL-16, A-24, docs/contracts/room-availability.md §1
- **Ambiguity:** A-24 says a stay is bookable if every night is inside "one of" the room's ranges. Two ranges that touch, like [1 Mar, 10 Mar) and [10 Mar, 20 Mar), cover an 8-12 Mar stay together but not separately. Member 6's hold checks that one range covers the whole stay.
- **Interpretation:** ranges are half-open (`startDate` = first night, `endDate` = day after the last night) and must not share a night (409 `RANGE_OVERLAP`). When a range is added or edited so that it touches another one, the two are saved as one range, which keeps the earlier range's id. So "every night is inside some range" and "one range covers the stay" always give the same answer, for search and for booking.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-503: Editing availability, blocking, deactivating and the status view
- **Sources:** HTL-05, HTL-06, HTL-08, A-25, A-45, A-48, docs/contracts/room-availability.md §3-4
- **Ambiguity:** the requirements don't give the request shape for editing ranges and blocks, or limits for blocks and the status view.
- **Interpretation:**
  - `PATCH /api/hotels/:id/rooms/:roomId/availability` takes one `action`: `UPDATE_RANGE` (rangeId, startDate, endDate), `REMOVE_RANGE` (rangeId), `BLOCK` (startDate, endDate) or `UNBLOCK` (blockId, returned by `BLOCK`).
  - Taking nights out of availability (shrinking or removing a range) is refused with 409 `RANGE_HAS_RESERVATIONS` if any of those nights is BOOKED (Confirmed or Completed) or HELD by an unexpired Pending Payment reservation. Expired holds don't count.
  - A block is refused with 409 `DATES_NOT_FREE` if any night is booked, held by an unexpired hold, or already blocked. Expired holds on those nights are released first. A block can't start before today in the hotel's city time zone (400 `DATE_IN_PAST`) and covers at most 366 nights. A block may cover nights outside the availability ranges.
  - Deactivating a room (`PATCH .../rooms/:roomId` with `isActive: false`) is refused with 409 `ROOM_HAS_RESERVATIONS` while it has a BOOKED or unexpired HELD night from today on. Past stays don't block it. `isActive: true` reactivates it.
  - Deleting a room deletes its blocks too.
  - The status view (`GET /api/hotels/:id/availability?from&to[&roomId]`) shows at most 62 nights per request. It includes deactivated rooms, with `isActive: false`.
  - Deactivating and range edits save only if the room's version (`__v`) hasn't changed since their check, and bump it; otherwise they check again. Member 6's hold bumps the same version inside its transaction (PR #31), so a hold can't slip in between the check and the save. Blocks and holds can't race, because both claim `room_nights` and the unique index lets exactly one win.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-504: Hotel search details
- **Sources:** HTL-11, HTL-12, HTL-15, HTL-02, ITN-25, A-02, A-26
- **Ambiguity:** HTL-12 filters on "the price of the cheapest qualifying room" without defining "qualifying". The requirements also don't say how "check-in not in the past" applies to a country with several time zones, how rooms relate to guests, or how to pick a city group for ITN-25.
- **Interpretation:**
  - **Qualifying room:** a free room qualifies if it can be one of the requested rooms in a combination that fits the guests: its max occupancy plus the largest (rooms − 1) other free rooms is at least the guest count. With rooms = 1, that is a free room big enough for all guests. The search result's `pricePerNight` is the cheapest qualifying room's price, and minPrice/maxPrice (inclusive) apply to it.
  - **Rooms and guests:** each room needs at least one guest (as in Member 6's booking), so `guests` must be at least `rooms` (400 `TOO_FEW_GUESTS`). `rooms` defaults to 1.
  - **Location:** search uses `cityId` or `countryCode`, not both (400 `ONE_LOCATION_ONLY`). Both must exist in the reference data (400 `INVALID_LOCATION`).
  - **"Today":**
    - For a city search, check-in before today in that city's time zone is 400 `CHECK_IN_IN_PAST`.
    - For a country search, the 400 is returned only if check-in is past in every city of the country. Otherwise, cities where it is already past are left out of the results.
  - **Sort:** `price` (default) or `rating`, with `-` for descending. Unrated hotels are always last when sorting by rating. Ties are broken by price, then id. Results are paginated (`page`, `limit`).
  - **Available rooms:** `GET /api/hotels/:id/rooms/available` returns the free rooms in the shared page envelope (GEN-05): the stay fields (`hotelId`, dates, `nights`, `currency`) on top, then `items`, `page`, `limit`, `total`, `totalPages`. `sort` is `pricePerNight` (default, cheapest first) or `-pricePerNight`; equal prices are ordered by room name. The hotel page's `availableRooms` still lists every free room, cheapest first, like its newest reviews (a hotel's rooms are few, and the page needs them all to choose). `totalPrice` = price per night × nights, rounded to cents.
  - **ITN-25:** the caller picks `group`, the 1-based position in the itinerary's `cityGroups` (as returned by `GET /api/itineraries/:id`). Check-in is the group's first date, and check-out is the day after its last date. Only the itinerary owner (role USER) can use it. Another user's itinerary is 404, like Member 7's endpoints.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-505: Review details
- **Sources:** HTL-23, HTL-24, HTL-02, GEN-10, ACC-12, A-32, A-49, docs/contracts/content-moderation.md
- **Ambiguity:** the requirements don't say who may write or see reviews in edge cases, how the average is rounded, or how many reviews the hotel page shows.
- **Interpretation:**
  - **Who reviews:** only a USER who owns a reservation with status `COMPLETED` can review it. Member 6's job sets COMPLETED after the check-out date. A reservation in any other state is 409 `BOOKING_NOT_COMPLETED`. Another user's reservation is 404, so it stays invisible. Admins and moderators get 403; admins act through the moderation endpoints.
  - **One review per reservation:** a unique index on `bookingId` enforces it (409 `REVIEW_ALREADY_EXISTS`). If the author deletes the review, the stay can be reviewed again.
  - **Average:** `ratingAvg` is the mean of the visible reviews, rounded to 2 decimals, and `null` while there are none. It is recalculated in the same transaction as every create, edit, delete, hide and unhide. Each recalculation increments the hotel's version, so concurrent reviews of one hotel are serialized and the average is never computed from a stale set.
  - **Visibility:** hidden reviews (GEN-10) are listed only for their author and for admins, with `isHidden: true`. They are always left out of the average (A-49), even after the author edits them.
  - **Hotel page:** the page shows the 5 newest visible reviews. `GET /api/hotels/:id/reviews` lists all of them, newest first and paginated, with the average and count. A deactivated hotel's reviews are 404 for the public, like its page (A-500).
  - **Deactivated authors:** a review whose author deactivated their account stays, shown with author "Deleted user" (ACC-12).
  - **Reporting:** a review can be reported if it is not hidden, or if it is the reporter's own; Member 8 then refuses own content. The admin report list shows the rating and the first 100 characters of the text.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-309: Flight cancellation runs in one transaction
- **Sources:** FLT-06, FLT-22, FLT-26, GEN-11, A-09
- **Interpretation:** POST /api/flights/:id/cancel sets the flight to CANCELLED (only if it is still SCHEDULED), then calls Member 4's cancelBookingsForFlight, writes the FLIGHT_CANCELLED notifications and the FLIGHT_CANCELLED audit entry, all in one MongoDB transaction. If any step fails, nothing is kept. A payment that confirms a booking while the transaction runs causes a write conflict, and the transaction is retried and then sees the booking as CONFIRMED, so it is cancelled and refunded. A payment that arrives after the commit finds an EXPIRED booking and is refunded by Member 6 (booking-states contract). The e2e test checks the result but cannot create this race.
- **Owner:** Member 3 (Mohamed Sayed), with Member 4
- **Status:** open question for Member 4 and Mazen: cancelBookingsForFlight reads PENDING_PAYMENT and CONFIRMED bookings in one query instead of two steps; I rely on the transaction retry instead of changing their code

### A-310: Who is notified when a flight is cancelled
- **Sources:** FLT-06, GEN-01
- **Interpretation:** Every user with a Pending Payment or Confirmed booking on the flight gets one FLIGHT_CANCELLED notification, even if they hold several bookings. The text is the same for all of them (notifyMany sends one message), so it says that paid bookings are refunded in full and unpaid holds were released. The notification links to the FLIGHT, not to a single booking.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed working interpretation; implemented with e2e tests

### A-311: A failed refund submission does not undo the cancellation
- **Sources:** FLT-06, PAY-03
- **Interpretation:** The refund records are created inside the transaction. Sending them to Stripe happens after the commit (processProviderCancellationRefunds). If that step fails, the error is logged, the flight and bookings stay cancelled, the endpoint still answers 200 and the refund stays PENDING. Only Scheduled flights can be cancelled (409 FLIGHT_NOT_CANCELLABLE otherwise), so a second request does not notify or audit again.
- **Owner:** Member 3 (Mohamed Sayed), with Member 6
- **Status:** open question for Member 6: how is a PENDING refund retried?

### A-312: Itinerary flights, destination airports and dates
- **Sources:** ITN-26, FLT-11, FLT-12, A-44, A-307, A-504
- **Ambiguity:** "any airport in the first day's city" does not say how the airports are searched, what the default dates are, or what happens when the itinerary has no days, the city has no airport, or the origin is itself in that city.
- **Interpretation:**
  - **Destinations:** every airport whose city is the city of day 1 is searched with the same code as `GET /api/flights/search` (FLT-11, FLT-12, FLT-15). The answer has one entry per destination airport, ordered by IATA code. `page` and `limit` apply inside each entry, not across airports.
  - **Dates:** the outbound date defaults to the itinerary start date. The return date defaults to the date of the last day, which is the start date plus (number of days - 1), worked out from the days like Member 7's `endDate` (A-44). Both can be overridden with `departureDate` and `returnDate`.
  - **Origin:** an airport equal to `from` is skipped. If it is the only airport in the city, the answer is 400 `ORIGIN_IS_DESTINATION`.
  - **Errors:** an itinerary with no days is 400 `ITINERARY_HAS_NO_DAYS`. A first-day city with no airport is 400 `NO_AIRPORT_IN_CITY`.
  - **Access:** only the itinerary owner (role USER) can use it. Another user's itinerary is 404 `ITINERARY_NOT_FOUND`, like ITN-25 (A-504).
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed

### A-313: Itinerary flights, one way or round trip
- **Sources:** ITN-26, FLT-12 (a), A-307
- **Ambiguity:** ITN-26 says "one-way or round-trip" but not which one is the default or how the caller chooses.
- **Interpretation:**
  - The default is `ONE_WAY`. The search is a round trip only if the caller sends `tripType=ROUND_TRIP` or a `returnDate`.
  - `tripType=ONE_WAY` together with a `returnDate` is 400 `INVALID_TRIP_TYPE`.
  - The return date defaults to the last day's date only for a round trip. For a one-day itinerary this equals the outbound date, so the lists are independent as in A-307.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed

### A-314: Search infant fare uses the booking formula
- **Sources:** FLT-12 (b), FLT-19, A-42, A-308
- **Ambiguity:** The whole-party price in flight search and the total of a booking could round differently, so a user might see one price in search and a different one at booking.
- **Interpretation:**
  - Each infant pays 10% of the fare, rounded to cents. The party total is then summed and rounded once.
  - This is the same rule as booking (A-42, Member 4's `calculateFlightPricing`). Search now uses the same formula (`fare * 0.1`) so both round the same way.
  - Checked by reading Member 4's code only. Not tested with a fare that lands exactly on half a cent. If booking's formula changes, search must change too.
  - This settles A-308. Booking code was not changed.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** proposed

### A-600: Hotel cancellation shows the refund before confirming
- **Sources:** HTL-21, HTL-10, PAY-03, A-417 (same pattern for flights)
- **Ambiguity:** HTL-21 says the user cancels "after seeing the HTL-10 refund", but Milestone 1 has no UI and only one cancel endpoint is listed.
- **Interpretation:** `POST /api/hotel-bookings/:id/cancel` takes `confirm: false` to return the current refund quote (days before check-in in hotel-local dates, refund percent, refund amount on the full total, USD) without changing anything. To cancel, the client sends `confirm: true` with `expectedRefundAmount` and `expectedRefundPercent` from that quote. The server recomputes the quote inside the cancellation transaction; if it no longer matches, it answers `409 REFUND_QUOTE_CHANGED` and changes nothing, so the user must preview again. A zero refund still needs confirmation and creates no Stripe refund.
- **Owner:** Member 6 (Mohamed Reyad Mohamed)
- **Status:** proposed; implemented with e2e tests

### A-61: Itinerary id fields are stored as ObjectIds
- **Sources:** ITN-01, ITN-21, ITN-25, ITN-26, A-44, A-47, A-504, A-312
- **Ambiguity:** the itinerary schema declared `ownerId`, `clonedFrom.itineraryId`, `clonedFrom.authorId` and `transportCosts.dayId` with `type: Types.ObjectId`. With our Mongoose version that compiles to `Mixed`, so the API stored `ownerId` as the user's id string. Member 7's own queries also use the string, so they worked. Member 5's ITN-25 and Member 3's ITN-26 query `ownerId` as an ObjectId, so they answered 404 to the owner for every itinerary created through the API. Their tests did not catch it because they insert itineraries with an ObjectId directly.
- **Interpretation:**
  - The four fields use `SchemaTypes.ObjectId`. Mongoose now casts both writes and queries, so a string id and an ObjectId id find the same itinerary.
  - Every comparison in the itineraries module already goes through `String()`, so nothing else changes.
  - Itineraries saved on Atlas before this fix keep a string `ownerId`. The public search still finds them (it already matches both forms), but their owner can no longer open them as their own. Grading data is created fresh through the API, so no Atlas migration is run (CLAUDE.md: no writes to the shared Atlas).
  - Other modules' schemas have the same `Mixed` declarations (Member 2's note in accounts.md), but they always write real ObjectIds, so their queries match. They are left unchanged on deadline day to avoid risk.
  - Regression test: `test/e2e/itinerary-api-ids.e2e-spec.ts` creates an itinerary through the API and calls ITN-25 and ITN-26. Without the fix, 3 of its 5 tests fail.
- **Owner:** Member 1 (Team Leader fix in Member 7's schema, deadline day), with Members 3, 5 and 7
- **Status:** implemented with e2e tests

### A-62: Reporting and moderating itineraries
- **Sources:** GEN-09, GEN-10, ITN-20, ITN-21, A-32, A-50, content-moderation contract §3
- **Ambiguity:** GEN-09 and GEN-10 cover itineraries, but no ITINERARY handler was registered, so every report or admin action on an itinerary answered 501. The contract does not say who may report a Private itinerary or what an admin delete does to clones.
- **Interpretation:**
  - Member 7's `backend/src/itineraries/itinerary-moderation.ts` (PR #46) implements the contract interface for ITINERARY. The Team Leader had merged an equivalent handler in #43 while #46 was being written. #46 replaced it, so the module owner's code ships.
  - **Reportable:** the owner can always see it (Member 8 then refuses own content with 400). Anyone else can report it only if it is Public, not hidden and its author is not deactivated (A-50). Otherwise it is 404, as in the public detail endpoint.
  - **Hide/unhide:** `ItinerariesService.setHidden` uses a conditional update on `{ _id, isHidden: !hidden }`, so exactly one of two concurrent admins gets `changed: true` and writes the audit entry. Hidden itineraries leave public search and detail but stay visible to their owner and admins (contract §1).
  - **Delete:** `deleteByAdmin` removes the document and only the image files no clone still uses. Clones are independent copies and stay (ITN-21).
  - **Admin preview:** the itinerary title.
  - Member 8's two tests that expected 501 for itineraries now expect 404 for a missing itinerary.
- **Owner:** Member 7, recorded by Member 1 (Team Leader)
- **Status:** implemented with e2e tests (`test/e2e/itinerary-moderation.e2e-spec.ts`)

### A-63: No new payment for a hold whose provider was deactivated
- **Sources:** ACC-15, PAY-01, HTL-18, FLT-22, GEN-11
- **Ambiguity:** ACC-15 says a deactivated hotel or airline "can't be booked" and that Confirmed bookings stay valid. Search and new holds already refuse an inactive provider, but a hold created just before the deactivation could still be paid.
- **Interpretation:**
  - `POST /api/payments` and `POST /api/payments/:id/retry` answer `409 PROVIDER_INACTIVE` when the booking's hotel, or any airline on its segments, has `isActive: false`. Nothing is sent to Stripe and no payment record is created.
  - The hold is not released early. It expires at its normal time, and the expiry job releases its rooms or seats (HTL-18, FLT-22).
  - A payment already sent to Stripe before the deactivation still confirms through the signed webhook. The user has already paid, and ACC-15 keeps bookings that become Confirmed valid.
  - The check only refuses a provider that exists and is marked inactive. It does not refuse a missing one, because some test fixtures use placeholder airline ids.
- **Owner:** Member 1 (Team Leader, in Member 6's payments module on deadline day), with Members 2 and 6
- **Status:** implemented with e2e tests (`test/e2e/payments.e2e-spec.ts`, ACC-15 cases)

### A-64: The frontend uses Next.js's classic rendering model (Cache Components off)
- **Sources:** PDF rendering strategies (Static, SSR, ISR, Client), Milestone 2 work plan section 2 ("Rendering") and every member's route table, GEN-14
- **Ambiguity:** Next.js 16's `create-next-app` turns on `cacheComponents` (Partial Prerendering with `"use cache"`) by default. In that model, `export const revalidate` and `export const dynamic` are not available. A page's strategy comes from where cached and uncached work sits, so it doesn't map one-to-one onto the Static / SSR / ISR / Client labels that the work plan assigns and each member must justify.
- **Interpretation:**
  - `frontend/next.config.ts` leaves `cacheComponents` (and `partialPrefetching`) off. Each route picks its strategy with the standard tools:
    - Static: no request data.
    - SSR: reads cookies or uses `cache: 'no-store'`, as `serverFetch` does.
    - ISR: `export const revalidate = <seconds>` with `publicFetch`.
    - Client: `'use client'` components with `apiClient`.
  - The root layout never reads cookies or headers, so it doesn't force every route to be dynamic.
  - The `next build` route table (○ Static, ƒ Dynamic, ISR with its revalidate time) is the evidence for docs/frontend/rendering.md.
- **Owner:** Member 1 (frontend foundation)
- **Status:** implemented (Milestone 2, Phase 1 of the foundation)

### A-65: What the frontend does with guests, wrong roles and temporary passwords
- **Sources:** ACC-10, ACC-07a, ACC-08, ACC-11, GEN-13, GEN-16, Milestone 2 work plan (Member 1 auth helpers, Member 2 role-based redirect)
- **Ambiguity:** ACC-10 says guests are asked to log in and then return to what they were doing. It doesn't say what a logged-in user of the wrong role sees on another role's page, or what an account with a temporary password sees on the frontend.
- **Interpretation:**
  - **Guest on a private page** (the list in `frontend/lib/auth/routes.ts`, taken from the work plan's route tables): redirected to `/login?returnTo=<path and query>`. `returnTo` is accepted only as a path on this site (`safeReturnTo`), so it can't be used as an open redirect.
  - **Wrong role** (e.g. a traveller opening `/admin`): redirected to a static `/forbidden` page ("You don't have access to this page") with a link to their own home. A moderator of the other provider type is treated the same way.
  - **Temporary password** (`mustChangePassword`, ACC-07a): sent to `/account/password` (Member 2's page) from any other page. The backend already answers 403 `PASSWORD_CHANGE_REQUIRED` everywhere else.
  - **Session ended** (`SESSION_EXPIRED`, or a refresh that fails): the stale cookies are cleared with `/auth/logout`. On a private page the user goes to `/login?returnTo=...`; on a public page they continue as a guest.
  - All of this is convenience. The backend still decides every role and owner (GEN-13, ACC-11).
- **Owner:** Member 1 (frontend foundation), with Member 2 (login and change-password pages)
- **Status:** implemented (Milestone 2, Phase 2 of the foundation); unit-tested in `frontend/tests/unit/`

### A-66: The home page's search opens the results pages with the backend's query names
- **Sources:** GEN-14, GEN-15, FLT-11, FLT-12, HTL-11, Milestone 2 work plan (Member 1 home page "flight and hotel search entry"; Members 3 and 5 "search state lives in the URL")
- **Ambiguity:** The work plan gives `/` a flight and hotel search entry that leads to Member 3's `/flights` and Member 5's `/hotels`, and says their search state lives in the URL, but it doesn't name the query parameters, what the home forms check, or how a hotel destination is sent.
- **Interpretation:**
  - **Names:** the URLs use exactly the backend's query names, so the results pages can pass `searchParams` straight to the search endpoints: `/flights?from=&to=&departureDate=&returnDate=&adults=&children=&infants=&cabinClass=` (`GET /api/flights/search`) and `/hotels?cityId=|countryCode=&checkIn=&checkOut=&guests=&rooms=` (`GET /api/hotels/search`). Zero children or infants, "any cabin" and a one-way trip's return date are left out.
  - **Hotel destination:** optional. A chosen city sends `cityId`; otherwise a chosen country sends `countryCode`; never both (the backend refuses both with `ONE_LOCATION_ONLY`). No destination searches everywhere, which the backend allows.
  - **Checks in the browser** only mirror rules the backend already enforces: different airports, at least one adult, no more infants than adults, a return date on or after the departure date, check-out after check-in, no more rooms than guests, and no date before today. "Today" is the browser's date; the backend checks dates again against the airport's or hotel's own time zone, and its message is shown by the results page.
  - The home page reads no cookies and needs no login, so it stays Static + Client.
- **Owner:** Member 1 (home page), with Members 3 and 5 (the results pages read these names)
- **Status:** implemented (Milestone 2, Phase 3 of the foundation); unit-tested in `frontend/tests/unit/search.test.ts`

### A-506: The hotel list (GET /api/hotels)
- **Sources:** HTL-01, ACC-13, ACC-15, GEN-05, docs/milestone-2/m1-audit.md (F2), docs/team-work-plan-m2.pdf (Member 5 carry-over)
- **Ambiguity:** the requirements have hotel search (with dates) and the hotel page, but no list of hotels. The admin needs one to create a moderator for a hotel (ACC-13), to deactivate a hotel (ACC-15) and for the `/admin/hotels` page. They don't say who may see deactivated hotels in it.
- **Interpretation:**
  - **Who sees what:** the list is public. Admins see every hotel and can filter by `isActive` (true, false, or omitted for both). Everyone else, including hotel moderators, sees active hotels only, so `isActive=false` gives them an empty list.
  - **Filters:** `search` matches part of the name, case-insensitive and literally (regex characters have no special meaning). `cityId` and `countryCode` (case-insensitive) narrow it to one place. No dates are needed, unlike `GET /api/hotels/search`.
  - **Sort and pages:** `name` (default), `starClass`, `ratingAvg` or `createdAt`, with `-` for descending; anything else is 400 `INVALID_SORT`. Paginated with the shared `ListQueryDto` and envelope (page size 10, at most 50).
  - **Row:** `_id`, `name`, `address`, `cityId`, `countryCode`, `starClass`, `imageUrl` (first photo or null), `ratingAvg`, `ratingCount`, `isActive` and `createdAt`. The full profile stays on `GET /api/hotels/:id`.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** proposed

### A-507: The hotel pages' URLs and the hand-over to the booking page
- **Sources:** HTL-02, HTL-11, HTL-12, HTL-15, HTL-16, ITN-25, A-66, docs/team-work-plan-m2.pdf (Member 5 `/hotels` and `/hotels/[id]`; Member 6 `/hotels/[id]/book`; Member 7 reuses the search components)
- **Ambiguity:** HTL-15 says the visitor selects one or more free rooms to book, and HTL-16 (Member 6's `/hotels/[id]/book`) books them, but the work plan doesn't say how the hotel page passes the stay and the picked rooms to the booking page, which URL parameters the hotel pages read, or what `/hotels` does without a destination.
- **Interpretation:**
  - **Destination:** HTL-11 searches "by city or country", and `GET /api/hotels/search` refuses a search with neither (400, field `cityId`). So `/hotels` asks for a country (a city is optional) and, with no destination in the URL, shows a prompt instead of calling the backend. A-66 says a home-page search with no destination "searches everywhere"; the backend doesn't allow that, which was raised with Member 1.
  - **Results:** `/hotels` uses A-66's names plus the filters, sort and page: `minPrice`, `maxPrice`, `minRating`, `sort` (`price` default, `-price`, `rating`, `-rating`) and `page`. Defaults (1 room, price sort, page 1) are left out of links. Malformed values are ignored and the defaults used.
  - **Hotel page:** `/hotels/{id}?checkIn=YYYY-MM-DD&checkOut=YYYY-MM-DD&guests=N` (and `rooms=N` when more than 1 was searched). Both dates, with check-out after check-in, list the rooms free for that stay; otherwise the page shows the hotel's rooms without availability. `page` is the reviews page (5 per page).
  - **Booking hand-over:** "Book" opens `/hotels/{id}/book?checkIn=…&checkOut=…&guests=N&roomIds=<roomId>,<roomId>`, with the ids of the ticked rooms comma-separated. Member 6's page reads them, assigns adults and children per room (HTL-16) and holds the rooms. The backend checks the rooms again.
  - **Itinerary search (ITN-25):** Member 7 uses `HotelSearchForm` with `variant="filters"` (no destination or dates; the city group sets them) and `HotelResults`, with the same filter names on its own page.
- **Owner:** Member 5 (Eyad Alsayed), with Member 6 (booking page) and Member 7 (itinerary search)
- **Status:** agreed: Member 6's `/hotels/[id]/book` (PR #93) reads exactly these parameters; unit-tested in `frontend/tests/unit/hotels-search-params.test.ts`

### A-418: Editing passengers re-enters document numbers
- **Sources:** FLT-19, FLT-21, A-402, `backend/src/flight-bookings/flight-bookings.service.ts` (`getForUser` projection)
- **Ambiguity:** FLT-21 lets the traveller review the booking before payment, and the backend accepts a new passenger list while the hold is pending (A-408). But the booking detail never returns `documentNumber` (A-402), so the frontend cannot fill it back in when the traveller edits passengers from the summary.
- **Interpretation:** "Edit passengers" on `/flights/[id]/book` fills in each traveller's name, date of birth and extra bags from the booking, and leaves the passport/ID number empty with a hint to enter it again. The re-submitted `POST /api/flight-bookings` replaces the whole list, so every document number is sent again; none is kept in the browser.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `components/flight-bookings/flight-passenger-form.tsx`)

### A-419: Checkout route type value for flights
- **Sources:** FLT-21, PAY-01, `backend/src/common/enums/booking.enum.ts` (`BookingType.FLIGHT`), docs/team-work-plan-m2.pdf (Member 6 checkout)
- **Ambiguity:** The booking summary's "Continue to payment" opens Member 6's checkout page, which takes a booking type and a booking id (`/checkout/[type]/[id]`). That page is not merged yet, so the exact `[type]` value is not fixed.
- **Interpretation:** the flight booking page links to `/checkout/FLIGHT/<bookingId>`, using the backend `BookingType` enum value. The value is one constant, `CHECKOUT_BOOKING_TYPE` in `frontend/components/flight-bookings/booking-utils.ts` (unit-tested), so it changes in one place if Member 6's route uses another value.
- **Owner:** Member 4 (Mohamed Nasr), to be confirmed with Member 6
- **Status:** implemented. Member 6's checkout route is merged and takes `FLIGHT`; `frontend/e2e/flight-booking.spec.ts` follows "Continue to payment" to `/checkout/FLIGHT/<bookingId>`.

### A-420: Matching a booked leg to its cabin on the booking page
- **Sources:** FLT-19, FLT-21, `backend/src/flight-bookings/dto/flight-booking.dto.ts` (`FlightBookingSegmentSummaryDto`), `backend/src/flights/flights.service.ts` (one cabin per class per flight)
- **Ambiguity:** To show baggage hints and airport time zones when resuming with `?bookingId=` alone, the page needs each booked leg's cabin from `GET /api/flights/:id`. The booking detail's segments have `flightId` and `cabinClass` but no `cabinId`.
- **Interpretation:** the page loads each leg's flight by the segment's `flightId` and takes the cabin whose `cabinClass` equals the segment's. A flight has at most one cabin of each class (adding a second gives 409), so the match is unique. If a flight or cabin cannot be loaded, the page still works without that leg's hints, and the backend still checks every baggage rule on save. The free allowance shown is the flight's current one; the backend uses the values stored with the hold.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `app/flights/[id]/book/page.tsx`)

### A-421: Which flight bookings in the list can be continued
- **Sources:** FLT-25, FLT-22, A-36, `backend/src/flight-bookings/dto/flight-booking.dto.ts` (`FlightBookingListItemDto`), `backend/src/flight-bookings/flight-bookings.service.ts` (`listForUser`)
- **Ambiguity:** `/bookings/flights` should let a traveller finish a held booking but not an expired one. The list items from `GET /api/flight-bookings` have `status` but no `expiresAt`, so the page cannot check the hold time itself.
- **Interpretation:** the page trusts the backend's status. `listForUser` marks the user's stale holds EXPIRED before it lists, and A-36 puts only unexpired Pending Payment bookings in Upcoming, so a `PENDING_PAYMENT` item was still held when the page loaded. It links to `/flights/<outbound flightId>/book?bookingId=<id>` ("Continue booking"). An `EXPIRED` item shows "Hold expired" with no link. If a hold runs out while the list is open, the booking page shows its expired state and the backend refuses passengers and payment (`HOLD_EXPIRED`). Only Confirmed, Completed and Cancelled bookings link to the details page, `/bookings/flights/<id>`.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `components/flight-bookings/booking-list-utils.ts`)

### A-422: Flight bookings list tabs and sort order
- **Sources:** FLT-25, GEN-05, A-36, `FlightBookingListQueryDto` (`group`, `status=EXPIRED`, sort fields `firstDepartureAt`, `createdAt`, `status`)
- **Ambiguity:** FLT-25 asks for the three groups but not their order, and A-36 makes expired holds a separate filter without saying how the page shows it.
- **Interpretation:** `/bookings/flights` has four URL tabs, `?group=upcoming|past|cancelled|expired` (Upcoming when missing or unknown), sent as `group=UPCOMING|PAST|CANCELLED` or `status=EXPIRED`. Upcoming is sorted soonest first (`sort=firstDepartureAt`), so the next trip is on top; Past, Cancelled and Expired are sorted latest first (`sort=-firstDepartureAt`, the backend default). Pages hold the backend's default 10 items.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `app/bookings/flights/page.tsx`)

### A-423: A changed refund quote is previewed again before cancelling
- **Sources:** FLT-26, FLT-09, GEN-03, A-417, `backend/src/flight-bookings/flight-bookings.service.ts` (`cancelForUser`), `backend/src/common/filters/all-exceptions.filter.ts`
- **Ambiguity:** A-417 says a confirmation whose expected amount or percent no longer matches returns `409 REFUND_QUOTE_CHANGED` "with the current quote". The service does put the quote on the exception, but the global error filter keeps only `code`, `message` and `details`, so the response the browser receives has no quote. The frontend cannot show the new refund from the 409.
- **Interpretation:** on `/bookings/flights/[id]`, "Cancel booking" first sends `confirm: false` and shows that quote in the confirmation dialog. Confirming sends `confirm: true` with the previewed `refundAmount` and `refundPercent` copied exactly from the preview response (0 is sent as 0). On `409 REFUND_QUOTE_CHANGED` the page sends `confirm: false` again, shows the new quote and keeps the dialog open with the backend's message, so the booking is only cancelled after the user confirms the new amount. Other errors (`BOOKING_NOT_CANCELLABLE`, `CANCELLATION_AFTER_DEPARTURE`, network) are shown in the dialog and nothing is cancelled. This corrects A-417's description of the 409 body at runtime; A-417 itself is unchanged.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `components/flight-bookings/cancel-booking.tsx`, `booking-details-utils.ts`); unit-tested

### A-424: What the flight booking details page offers
- **Sources:** FLT-23, FLT-25, FLT-26, PAY-03, A-421, `backend/src/flight-bookings/flight-bookings.service.ts` (`getETicketForUser`, `cancelForUser`), `backend/src/payments/payments.service.ts` (`createFlightCancellationRefund`)
- **Ambiguity:** the requirements list the details, e-ticket and cancellation but not which booking states show which action, nor how a cancellation without a refund appears.
- **Interpretation:**
  - **Actions:** the e-ticket is offered for Confirmed and Completed bookings (the backend's own rule). Cancel is offered only for Confirmed bookings before the first departure. A Pending Payment booking with time left on its hold links back to the booking page ("Continue booking"); one past `expiresAt`, or an Expired one, shows "Hold expired" and no action. Cancelled bookings offer nothing.
  - **List links:** this replaces the part of A-421 that limited "View details" to Confirmed, Completed and Cancelled bookings (A-421 itself is unchanged). Every card in `/bookings/flights` now links to this page, including Pending Payment (next to "Continue booking") and Expired bookings.
  - **Refund:** a refund record shows its status (Pending, Refunded, Failed), amount and percent. The backend creates no refund record when the refund is 0, so a Cancelled booking without one shows "No refund".
  - **E-ticket download:** the access cookie lasts 15 minutes and `/api` requests are not refreshed by `proxy.ts`, so the button refreshes the session first and then opens the PDF URL; if the session has ended it asks the user to sign in again.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `app/bookings/flights/[id]/`, `components/flight-bookings/booking-details-utils.ts`); unit-tested

### A-601: The checkout result page waits for the webhook and gives up politely
- **Sources:** PAY-01, HTL-17, FLT-23, Milestone 2 work plan (Member 6: the result page polls the booking until the webhook confirms it)
- **Ambiguity:** the work plan asks the result page to poll, but not how often, for how long, or what a succeeded attempt that has not been confirmed yet looks like.
- **Interpretation:**
  - The page is server-rendered from `GET /api/hotel-bookings/:id` or `GET /api/flight-bookings/:id`. While the booking is still Pending Payment with a pending or succeeded attempt, a client component calls `router.refresh()` every 2 seconds, 45 times (90 seconds), then offers "Check again".
  - Only the booking status (Confirmed or Completed, set by the signed webhook) shows "confirmed". A succeeded attempt on a still-pending booking is "waiting".
  - A failed latest attempt shows Stripe's reason (`GET /api/payments/:id`) and "Try again" while the hold lasts; checkout then uses `POST /api/payments/:id/retry`.
  - An expired hold says the rooms or seats were released and that a late successful payment is refunded in full (A-42).
- **Owner:** Member 6 (Mohamed Reyad Mohamed)
- **Status:** implemented (Milestone 2 frontend)

### A-602: Checkout loads Stripe.js from Stripe and asks for policy acceptance every time
- **Sources:** PAY-01, PAY-02, Milestone 2 work plan (Stripe Elements on the client; no new npm package without the leader's OK)
- **Ambiguity:** Stripe Elements is usually added with the `@stripe/stripe-js` and `@stripe/react-stripe-js` packages, which the frontend rules don't allow without approval. PAY-02 says the policies must be accepted before payment but not whether an earlier acceptance carries over to a retry.
- **Interpretation:**
  - Stripe.js v3 is loaded with `next/script` from `https://js.stripe.com/v3/` (what those packages do under the hood), so no package is added. The card is typed into Stripe's iframe; the browser sends our backend only the `pm_` PaymentMethod id. Only a `pk_test_` key from `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is accepted; without it the page says payments are not set up instead of faking one.
  - The "I accept the policies" box starts unticked on every visit, and each payment or retry first calls `POST /api/bookings/:type/:id/accept-policies`, which stores the time and a copy of the policies again.
  - A test card that needs 3-D Secure is handled with Stripe's `handleNextAction`; the webhook still decides the outcome.
- **Owner:** Member 6 (Mohamed Reyad Mohamed)
- **Status:** implemented (Milestone 2 frontend)

### A-603: The hotel booking page's starting guests and the step after the hold
- **Sources:** HTL-16, HTL-18, A-507, Milestone 2 work plan (Member 6: `/hotels/[id]/book`: rooms and guests per room, 10-minute hold, summary)
- **Ambiguity:** the hand-over gives one guest count for the whole stay, not per room, and the work plan lists a summary step after the hold without saying where it lives.
- **Interpretation:**
  - The page starts each room with one adult and spreads the remaining searched guests over the rooms without passing a room's maximum. The traveller changes the adults and adds children (each with an age 0 to 17) before holding.
  - A picked room that is no longer free for the stay (someone held it, or the hotel changed it) is listed as gone; the others can still be booked, or the traveller goes back to the hotel page.
  - After the hold, the page opens the shared checkout (`/checkout/HOTEL/{id}`). It already shows the summary (rooms, guests, prices, total from the server), the policies and the real hold countdown, so there is no separate summary page.
- **Owner:** Member 6 (Mohamed Reyad Mohamed)
- **Status:** implemented (Milestone 2 frontend)

### A-604: My hotel reservations: the Expired tab, the cancel dialog and reviews
- **Sources:** HTL-20, HTL-21, HTL-23, GEN-11, PAY-03, A-600, Milestone 2 work plan (Member 6: `/bookings/hotels`, `/bookings/hotels/[id]`)
- **Ambiguity:** HTL-20 names three groups (Upcoming, Past, Cancelled) but expired holds are a booking status too (GEN-11); the hotel cancel endpoint's 409 `REFUND_QUOTE_CHANGED` carries no new quote; and the work plan puts Member 5's review form on completed stays, but that form isn't merged yet.
- **Interpretation:**
  - The list has four tabs: Upcoming, Past and Cancelled (the backend's groups) and "Expired holds" (`status=EXPIRED`, which the groups leave out), all in the URL.
  - Cancelling previews the refund first and confirms with the exact quoted amount and percent. On `REFUND_QUOTE_CHANGED` the page asks for a new preview and keeps the dialog open with the backend's message, so the traveller confirms the new amount. A zero refund still asks for confirmation.
  - The details page shows the latest payment and the latest refund (PAY-03), and a failed refund's Stripe message.
  - The review section (HTL-23) is Member 5's `<BookingReview>`, merged in #99, placed in the details page's side column under the status: the form (or the review, with Edit and Delete) on a Completed stay, a note that reviews open after check-out on a Confirmed one, and nothing for other statuses. Until #99 was merged the page showed no review form rather than a stand-in.
- **Owner:** Member 6 (Mohamed Reyad Mohamed)
- **Status:** implemented (Milestone 2 frontend), including the review section

### A-605: The hotel moderator sees the guest's name, not their contact details
- **Sources:** HTL-22 ("view reservations for their hotel (guest, dates, status)"), ACC-11, Milestone 2 work plan (Member 6: `/hotel/reservations`)
- **Ambiguity:** HTL-22 asks for the guest, but `GET /api/hotels/:id/reservations` returned only the guest's user id, which means nothing to a moderator. The requirement doesn't say which guest details to show.
- **Interpretation:**
  - Each reservation in the moderator's list carries `guestName`: the name on the guest's account (or `null` if the account no longer exists). The email, phone and every other account field stay private; the list already has the dates, rooms, adults, children's ages, status, reference and total.
  - The page lists every reservation of the moderator's ONE hotel (taken from their account by `requireModerator`, never from the URL), by check-in date, including holds awaiting payment and expired ones, each with its status.
- **Owner:** Member 6 (Mohamed Reyad Mohamed)
- **Status:** implemented (Milestone 2)

### A-425: What the airline moderator's bookings page shows
- **Sources:** FLT-29, GEN-05, A-415, A-416, `backend/src/flight-bookings/dto/flight-moderator-booking.dto.ts`, `backend/src/flight-bookings/flight-bookings.service.ts` (`listForFlight`, `exportPassengers`)
- **Ambiguity:** FLT-29 names the booking fields, the seats remaining and the CSV, but not the order of the list, whether the CSV follows the page on screen, or how the flight is identified on the page.
- **Interpretation:**
  - The table shows exactly the fields FLT-29 names: reference, passenger names (with adult, child or infant), cabin, seats and status. The backend sends no price, booking time or booking id for this view, and FLT-29 asks for none.
  - "Seats remaining per cabin" is shown for every flight, also one without bookings. "Seats" in a row counts adults and children only, because infants have no seat.
  - The list is sorted newest first (the backend default), by reference or by status. An unknown `?sort=` falls back to newest first. Page links keep the sort; a new sort starts at page 1.
  - The CSV is always the whole flight, one row per passenger, whatever page or sort is on screen. The page says so.
  - The title (flight number, route, local departure time, flight status) comes from the public `GET /api/flights/:id`. If that request fails, the page keeps a plain title and still shows the bookings.
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `app/airline/flights/[id]/bookings/`, `components/flight-bookings/moderator-bookings-utils.ts`); unit-tested

### A-426: A moderator opening another airline's flight
- **Sources:** FLT-29, ACC-13, GEN-13, GEN-16, A-65, `backend/src/accounts/access.ts` (`assertModeratorAssignment`)
- **Ambiguity:** the flight id is in the URL, so an airline moderator can open the bookings page of a flight that is not their airline's. The requirements say the request is rejected, not what the page shows.
- **Interpretation:** the page requires an airline moderator (`requireModerator('AIRLINE')`: guests go to login, other roles to `/forbidden`), and the backend compares the flight's airline with the account's one assigned airline. On its 403 `PROVIDER_NOT_ASSIGNED` the page shows the backend's message, with no data and no "Try again". It does not redirect to `/forbidden`, whose text is about another type of account. An unknown flight (404) and a malformed id both show "Flight not found".
- **Owner:** Member 4 (Mohamed Nasr)
- **Status:** implemented (Milestone 2 frontend, `app/airline/flights/[id]/bookings/page.tsx`); unit-tested

### A-508: Reading my review of a reservation, and the author's id on reviews
- **Sources:** HTL-23, GEN-09, docs/team-work-plan-m2.pdf (Member 5's ReviewForm on Member 6's completed reservations, "plus edit and delete"; Member 8's report button on reviews)
- **Ambiguity:** HTL-23 lets the traveller edit and delete their review, but the API had no way to read the review of a reservation, so a reservation page could not show it (or its id, needed to edit or delete it) after a reload. Member 8's report button hides itself on the user's own content when it gets the owner's id, but reviews didn't carry one.
- **Interpretation:**
  - `GET /api/hotel-bookings/:id/review` (role USER) returns `{ review }`: the traveller's review of that reservation, or `null` before they write one (also for a reservation that isn't Completed yet). Another user's reservation is 404 `BOOKING_NOT_FOUND`, like the other review endpoints (ACC-11).
  - Every review view (`POST`, `PATCH`, the hotel's list and the hotel page) includes `userId`, the author's id, so `<ReportButton ownerId>` is hidden on the user's own review. The backend still refuses a report of your own review.
  - The frontend `<BookingReview bookingId status>` shows the form or the review (with Edit and Delete) on a Completed reservation, a note on a Confirmed one, and nothing otherwise.
- **Owner:** Member 5 (Eyad Alsayed); Member 6 places `<BookingReview>` on `/bookings/hotels/[id]`
- **Status:** implemented; e2e `backend/test/e2e/hotels-reviews.e2e-spec.ts`, unit `frontend/tests/unit/hotels-review.test.ts`

### A-315: Times in the flight forms are the airport's local time
- **Sources:** FLT-03, FLT-05, GEN-06, A-300
- **Ambiguity:** FLT-03 says the times are entered in each airport's local time, but a browser form could read them in the moderator's own zone.
- **Interpretation:** the forms use `datetime-local` inputs, labelled with the airport they belong to, and send the text (`YYYY-MM-DDTHH:mm`) unchanged. The browser never converts it; the backend converts it to UTC with the airport's IANA zone. The edit page fills the form from the `local` strings of `GET /api/flights/:id`.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** implemented (Milestone 2 frontend)

### A-316: Editing a flight or a cabin sends only what changed
- **Sources:** FLT-05, A-300, `backend/src/flights/flights.service.ts` (`NOTHING_TO_UPDATE`, `AIRPORTS_LOCKED`)
- **Ambiguity:** FLT-05 lets the moderator edit times, prices and seats, and locks airports once the flight has a booking. It does not say what the page sends.
- **Interpretation:** the page compares the form with the saved values and sends only the differing fields. If nothing differs it shows "Nothing changed" and sends no request. Unchanged airports are therefore never sent, so they cannot trigger the lock.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** implemented (Milestone 2 frontend)

### A-317: What the moderator's and the administrator's lists show
- **Sources:** FLT-30, FLT-01, GEN-04, GEN-05
- **Ambiguity:** the requirements do not say how the lists are filtered, or what an unknown filter or another airline's flight shows.
- **Interpretation:**
  - `/airline/flights` shows every status, with a status tab (All, Scheduled, Cancelled, Departed) and a flight-number search of up to 8 characters, both in the URL. An unknown status in the URL means "all".
  - `/admin/airlines` has an All, Active and Inactive tab (`isActive`) and a search by name or code, both in the URL.
  - A moderator who opens another airline's flight, or a malformed id, sees "Flight not found". The backend refuses the change anyway.
  - An empty list says why: no flights at all, no match for the filter, or a page past the last one.
- **Owner:** Member 3 (Mohamed Sayed)
- **Status:** implemented (Milestone 2 frontend)

### A-509: How the hotel dashboard finds a room's blocks, and the status view's default dates
- **Sources:** HTL-06, HTL-08, docs/team-work-plan-m2.pdf (Member 5 `/hotel/rooms/[id]`: "availability ranges and blocked dates"; `/hotel/availability`: "Available/Booked/Blocked")
- **Ambiguity:** The room page must show a room's blocked dates so the moderator can lift them, but the API has no endpoint that lists a room's blocks; the status view (`GET /api/hotels/:id/availability`) shows at most 62 nights at a time, and the plan doesn't say which dates it opens on.
- **Interpretation:**
  - The room page and `/hotel/availability` read the status view for a window kept in the URL (`?from=&to=`), by default 14 nights from today in the hotel's city. Earlier and Later move the window by its length; the form refuses more than 62 nights.
  - The room page lists the blocks in that window, grouping consecutive BLOCKED_RANGE nights with the same `blockId`. Lifting a block (UNBLOCK) lifts the whole block, including nights outside the window, and the dialog says so.
  - No backend change was needed: `GET /api/hotels/:id` already returns inactive rooms and their date ranges to the hotel's moderator.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** implemented; unit-tested in `frontend/tests/unit/hotels-manage.test.ts`

### A-510: What the admin hotels page does, and how the hotel browser tests choose their data
- **Sources:** HTL-01, ACC-13, ACC-15, docs/team-work-plan-m2.pdf (Member 5 `/admin/hotels`: "Hotel list and create form"), docs/frontend/conventions.md section 16 (browser tests)
- **Ambiguity:** The plan doesn't say whether `/admin/hotels` also assigns moderators or which filters it offers. The browser tests share one seeded database with every other member's tests, and some of those take the first hotel of `GET /api/hotels`.
- **Interpretation:**
  - `/admin/hotels` lists every hotel (deactivated ones too, ACC-15) with the filters the backend already offers (status, part of the name, country, city, sort), creates a hotel with the same fields and checks as the moderator's profile form, and deactivates or reactivates a hotel through Member 2's provider action. Assigning a moderator stays on Member 2's New moderator page (ACC-13); the page points there after creating a hotel.
  - The New hotel form starts with no star class chosen, so the admin picks one on purpose.
  - Each browser test creates its own hotel (and moderator) and never changes seeded data. The test hotels' names start with "Z" and they are in Riyadh or Tokyo, which have no seeded hotel, so they never come first in the name-sorted hotel list or appear in other tests' city searches.
- **Owner:** Member 5 (Eyad Alsayed)
- **Status:** implemented; unit-tested in `frontend/tests/unit/hotels-admin.test.ts`, browser-tested in `frontend/e2e/hotels-dashboard.spec.ts`

### A-807: Where the author sees a draft or hidden post (Milestone 2 frontend)
- **Sources:** BLG-02, BLG-03, BLG-04, GEN-10, Milestone 2 work plan (Member 8: `/blog/[id]` is ISR; "hidden content disappears from public pages; the author still sees it")
- **Ambiguity:** `/blog/[id]` must be ISR, so it is cached and read without cookies: it can't show a draft or a hidden post to its author without leaking that private view into the cache. The work plan doesn't say where the author sees it instead.
- **Interpretation:** the public post page shows only published, visible posts; drafts and hidden posts are 404 there for everyone, with a link to "My posts". The author sees them on `/blog/mine` (badges "Draft" and "Hidden by an admin") and on `/blog/[id]/edit` (SSR, read with the author's cookies), which shows a "Hidden by an admin" notice and a full preview. Comments are reloaded in the browser with the viewer's cookies, so a commenter still sees their own hidden comment, marked as hidden.
- **Owner:** Member 8 (Mekabaty)
- **Status:** implemented (Milestone 2 frontend, `app/blog/[id]/`, `app/blog/mine/`, `components/blog/post-interactions.tsx`)

### A-808: Keeping cached blog pages current after changes (Milestone 2 frontend)
- **Sources:** GEN-10, BLG-04, BLG-12, Milestone 2 work plan (ISR: "edits appear within a minute")
- **Ambiguity:** ISR pages can stay stale for up to 60 seconds, but hidden content should disappear from public pages, and the author expects their edit to show.
- **Interpretation:** after the backend accepts a change, the browser calls the server function `revalidateBlogPages` (`components/blog/revalidate.ts`), which drops the cached copy of the affected pages with `revalidatePath`: the post and its author page after the author creates, edits, publishes, unpublishes, deletes or changes the photos of a post; the post, every author page, or the itinerary's `/explore/[id]` page after an admin hides, unhides or deletes it. It only clears caches (never data), runs only for a signed-in account, accepts only well-formed ids, and the "every author page" and itinerary options are for admins only. Likes and comments don't clear the cache; their counts refresh within 60 seconds and the post page reloads them in the browser.
- **Owner:** Member 8 (Mekabaty)
- **Status:** implemented (Milestone 2 frontend)

### A-809: The admin report screen and the shared report button (Milestone 2 frontend)
- **Sources:** GEN-09, GEN-10, GEN-03, A-806, Milestone 2 work plan (ReportButton shared with Members 5 and 7)
- **Ambiguity:** GEN-10 lists dismiss, hide and delete, the work plan adds "unhide", but `GET /api/admin/reports` doesn't return whether content is hidden now.
- **Interpretation:**
  - `/admin/reports` has four tabs by report status (Open, Hidden = `CONTENT_HIDDEN`, Dismissed, Deleted) and a content type filter, all in the URL. Open reports offer Dismiss, Hide and Delete (`PATCH /api/admin/reports/:id`, with an optional note for the audit log). Reports closed as Hidden offer Unhide and Delete; Dismissed ones offer Hide and Delete (the direct `/api/admin/content/:type/:id` endpoints). The report's status says what was done at the time; if the content was changed since, the backend answers `changed: false` and the page says "already hidden/visible". Every action asks for confirmation.
  - Posts link to `/blog/[id]` and itineraries to `/explore/[id]`; comments and reviews have no page of their own, so their preview is shown.
  - `ReportButton` (`components/moderation/report-button.tsx`) takes `targetType`, `targetId` and the optional `ownerId`. Guests are sent to log in; it is hidden for staff roles and on the user's own content (the backend refuses both anyway). A repeat report shows the backend's `ALREADY_REPORTED` message and the button then reads "Reported".
- **Owner:** Member 8 (Mekabaty)
- **Status:** implemented (Milestone 2 frontend)

### A-700: Public itinerary detail checks visibility on every request
- **Sources:** ITN-20, ITN-21, Milestone 2 work plan (Member 7), PR #102 review
- **Ambiguity:** The work plan assigns ISR to `/explore/[id]`, but ITN-20 says going private removes an itinerary immediately. A cached page can outlive a visibility change made outside the editor.
- **Interpretation:** `/explore/[id]` uses uncached SSR so every request checks current backend visibility, including after a change made through Swagger or a deletion. The separate author listing still uses ISR; its refresh is best-effort after a successful editor write and does not determine whether the write succeeded.
- **Owner:** Member 7 (Eyad Nada)
- **Status:** superseded by A-701 (2026-12-11): `/explore/[id]` is ISR again, with on-demand refresh. Kept as a record.

### A-67: The platform currency is EGP (replaces A-06)
- **Sources:** PAY-04, ITN-18; the course's final evaluation pack (`docs/evaluation/SP1_Final_Evaluation_Student_Pack.xlsx`: "Platform currency: EGP" in the Preparation Guide, row CFG of the Seed List)
- **Ambiguity:** PAY-04 requires a single currency without naming it, and A-06 chose USD. The evaluation pack, published after Milestone 2, says the platform currency is EGP and prices every Seed List row in EGP (for example a 1,000 fare and a 900 room).
- **Interpretation:**
  - Every flight and hotel price, Stripe PaymentIntent, refund and refund notification uses **EGP**. Stripe receives `currency=egp`, and amounts go to Stripe in piastres (2 decimals, `toMinorUnits()`, A-42).
  - The value lives in one place on each side: `PLATFORM_CURRENCY` in `backend/src/common/constants.ts` and in `frontend/lib/config/currency.ts`. Nothing else hard-codes it. It is a constant, not an environment variable or a value the frontend fetches from the backend, so pages keep their rendering strategies and the frontend build doesn't need the backend.
  - The payment webhook checks the event's currency against the stored payment's currency.
  - A new account's preferred currency defaults to EGP. Itinerary budgets still accept any supported currency, and their forms start with EGP.
  - Exchange rates keep USD as their internal base (A-28). That is a calculation detail of the cache, not the platform currency.
  - Bookings already stored in USD in a development database keep their currency, but they can no longer be paid, because payment requires the platform currency. The evaluation uses its own database.
- **Owner:** Member 1 (Team Leader); files of Members 3, 4, 5, 6 and 7 changed by the Team Leader
- **Status:** confirmed (Team Leader, 2026-12-11)

### A-68: Confirming a payment from the PaymentIntent read back from Stripe
- **Sources:** PAY-01, HTL-17, FLT-23; the final evaluation pack (Seed List rows STR, FB1, FB3 to FB5, HB2, HB4, HB5: "Payments must be real Stripe test transactions")
- **Ambiguity:** PAY-01 says a booking is confirmed only after the webhook verifies success. The evaluation seed must create Confirmed bookings paid with real Stripe test payments, but it runs without a public URL or `stripe listen`, so no webhook may reach it.
- **Interpretation:**
  - The webhook's success handling is one shared method. A second caller, `PaymentsService.syncPaymentFromStripe(paymentId)`, reads the PaymentIntent back from Stripe with the secret key and passes it to that method only if Stripe says `succeeded`. Stripe's own data is still the only proof of payment, exactly as with a signed webhook.
  - Both callers check the amount (minor units), the currency and the booking type and id in the metadata against the stored payment, mark the payment paid once, and confirm the booking in one transaction, or refund in full when the hold had already expired.
  - It is idempotent in both orders: if the payment is already paid, the sync does nothing (and doesn't call Stripe); a webhook arriving after a sync finds the booking confirmed and changes nothing.
  - It is a service method, not an endpoint, so no client can trigger it. The live payment flow is unchanged: the checkout still waits for the signed webhook.
- **Owner:** Member 1 (Team Leader), in Member 6's payments module
- **Status:** confirmed (Team Leader, 2026-12-11)

### A-69: Refreshing cached public pages after an account is deactivated
- **Sources:** ACC-12, ITN-20, BLG-02, GEN-10; A-701, A-808
- **Ambiguity:** ACC-12 says a deactivated user's posts and public itineraries are hidden. Their pages (`/blog/[id]`, `/explore/[id]`, `/authors/[id]`) are ISR, so a cached copy could stay up to 60 seconds. The existing refresh functions require a signed-in account, but deactivation revokes every session first.
- **Interpretation:**
  - Just before deactivating, the account page reads the ids of the traveller's public itineraries and published posts. After the backend accepts the deactivation, it calls the server function `revalidatePagesThatAreGone` (`frontend/lib/cache/revalidate-gone.ts`) with those ids and the author's id.
  - That function needs no session but can't be misused: it clears a page only if the backend's public endpoint now answers 404 for it (an uncached request), so a page that is still public is never refreshed. It accepts only well-formed ids, at most 100 per call, and never changes data.
  - `proxy.ts` no longer redirects a server function call (a POST with a `Next-Action` header) to `/login` when the login cookies are missing. Redirecting such a call is useless, and each server function checks the user itself. Without this, the call from the account page was redirected because the account page is private. Only a POST carrying the header skips the redirect (`isServerFunctionCall` in `lib/auth/proxy-logic.ts`); any other request to a private page, including a GET with that header, is still sent to `/login` (unit and Playwright tests). The three server functions in the frontend were checked on 2026-12-11, and none relies on the proxy: `revalidateBlogPages` and `revalidateItineraryPages` ask the backend who is signed in (`getCurrentUser`, `GET /api/auth/me`) and refuse guests, and `revalidatePagesThatAreGone` acts only on pages the backend answers 404 for. None of them changes data.
  - It is best effort: if reading the ids fails, deactivation still goes ahead and the pages disappear at their next 60-second refresh.
- **Owner:** Member 1 (Team Leader); one call added to Member 2's account page
- **Status:** implemented (2026-12-11)

### A-701: `/explore/[id]` is ISR with on-demand refresh (replaces A-700)
- **Sources:** ITN-20, ITN-21, GEN-10, ACC-12; Milestone 2 work plan (Member 7: ISR); the final evaluation pack (Seed List REN1: "public itinerary (static/ISR)")
- **Ambiguity:** A-700 made the public itinerary page uncached SSR so that a private, hidden or deleted itinerary disappears at once. The work plan and the evaluation pack expect ISR.
- **Interpretation:**
  - `/explore/[id]` is ISR: `revalidate = 60`, no pages built ahead (`generateStaticParams` returns `[]`), read with `publicFetch` without cookies, the same pattern as `/blog/[id]` (A-808).
  - Every change made in the frontend that must show at once drops the cached copy with `revalidatePath`. The owner making it private, editing or deleting it calls `revalidateItineraryPages`. An admin hiding, unhiding or deleting it from the report screen calls `revalidateBlogPages`. The owner deactivating their account calls `revalidatePagesThatAreGone` (A-69).
  - A change made outside the frontend (for example straight through Swagger) can show the old page for up to 60 seconds. If a refresh fails, the editor now says the public pages update within a minute.
- **Owner:** Member 7 (Eyad Nada); the change was made by the Team Leader (Member 1) for the final evaluation
- **Status:** implemented (2026-12-11)

### A-70: How the evaluation seed fills the Seed List
- **Sources:** the final evaluation pack (`docs/evaluation/SP1_Final_Evaluation_Student_Pack.xlsx`, Seed List); ACC-18, GEN-12, FLT-03, HTL-11, HTL-23, PAY-01, PAY-03
- **Ambiguity:** the Seed List asks for data the normal flows can't create (bookings in the past, an expired hold, a departed flight), and leaves some owners and details open.
- **Interpretation:**
  - Every row goes through the real services where they allow it: registration, moderator creation, airlines, flights, hotels, rooms, holds, policy acceptance, payments, cancellations, reviews, itineraries, posts, reports and suspension. Every Seed List date is relative to D in Cairo local time.
  - Paid bookings are paid with the Stripe test method `pm_card_visa` and confirmed through the webhook's success path (A-68). Cancelled history (FB2, HB6) goes through the cancel services, with real Stripe refunds. Expired holds (FB7, HB3) are paid with `pm_card_chargeDeclined`; their hold is aged past 10 minutes, then the real expiry jobs release the inventory and cancel the PaymentIntent.
  - History rows the services refuse (F6 and FB6, HB1, the eleven RV1 stays) are booked and paid on a future date, then their dates are moved at least 7 days before the earlier of today and D by direct writes, and they are marked Departed or Completed. The RV1 reviews are then written through `ReviewsService`, with their dates spread out.
  - U1 to U7 own exactly what their rows say. Extra travellers T01 to T12 cover the rest: T01-T10 (with U5) write the RV1 reviews, T01-T11 write P4-P14, and T12 owns HOLD-F5 and HB3. Reporters are T05-T08, and C3 is T12's comment on P3.
  - Choices the pack leaves open:
    - F7 is AL1's CAI -> JFK (Cairo and New York zones), because AL2's row lists only F8, F10 and F11. FB2 is on F7.
    - EMPTY is CAI -> HND on D+5.
    - F10 and F11 use DXB.
    - F3 has a single Economy seat; FB7's expired hold on it released that seat.
    - F4's departure is moved by its moderator after FB1 and FB3 exist, so U1 has a real schedule-change notification (NOT1).
  - Moderators are created through the admin service (audit entries, LOG1), then their forced password change is cleared, so the evaluator logs in with the known password. The forced change itself is shown live with NEW-MOD.
  - Images are synthetic, generated in code (`backend/src/eval/images.ts`) and stored through the upload service (GEN-08).
- **Owner:** Member 1 (Team Leader)
- **Status:** confirmed (Team Leader, 2026-12-11)

### A-71: The evaluation database and its scripts
- **Sources:** the final evaluation pack (Preparation Guide: seeding, reset and re-apply); CLAUDE.md (only the Team Leader seeds; never drop or delete collections on the shared database)
- **Ambiguity:** the pack asks for a reset script, and CLAUDE.md forbids deleting data on the shared cluster.
- **Interpretation:**
  - The evaluation uses a separate database on the same cluster, named by `EVAL_MONGODB_DB_NAME`. The scripts refuse to run unless the name ends in `_eval`, `--confirm` matches it, it differs from `MONGODB_DB_NAME`, the Stripe key starts with `sk_test_`, and the live connection is that database.
  - Reset (Team Leader only) is the single exception to "never delete": it empties every collection of that database except the reference data and the FX cache (`deleteMany`, so indexes stay), deletes its stored images in `EVAL_UPLOAD_DIR`, and seeds again. The development database is never touched.
  - The seed refuses a database that already has data. It stops before writing anything if the official reference data lacks the second Egyptian city and airport (`SECOND_CITY` in `backend/src/eval/seed-list.ts`, now Luxor / LXR); these are never invented.
  - The evaluator kit (`eval-kit/`) and the evaluation upload folder are git-ignored. The demo password comes from `EVAL_PASSWORD` and is never hard-coded or printed.
- **Owner:** Member 1 (Team Leader)
- **Status:** confirmed (Team Leader, 2026-12-11)

### A-72: Another official city in place of Luxor while the datasets lack it
- **Sources:** the final evaluation pack (Seed List rows F1, F2, H4, I1, I2, I4; "No invented cities/airports"); A-70, A-71
- **Ambiguity:** the Seed List needs a second Egyptian city (Luxor), but the official datasets don't have it, and the course may not update them before the evaluation.
- **Interpretation:**
  - `--second-city=<official city id>` (seed, reset and check; default `luxor`) replaces Luxor at run time with an official city and its official airport. Nothing is invented. Without the option nothing changes, and the seed still refuses to run without the official Luxor rows.
  - Every amount stays as in the pack: F1/F2 cabins and prices, I4's 4,500 EGP, FB3's 500 refund and HB4's 450 refund (FB3 and HB4 don't use the second city).
  - F3, F4 and F5 never move: a city whose airport they use (RUH, LHR, CDG) is refused. Rows that would share the new route or airport move to another official airport: F6 (history), F7, F10/F11 and EMPTY. With Frankfurt, only F6 moves (CAI -> FRA becomes CAI -> DXB; it is a past, departed flight that search never shows).
  - The official data has no other Egyptian city, so the substitute is in another country. I1, I2 and I4 then list its country next to Egypt, because the itinerary pages name each city by its country. The intercity transport mode becomes "Flight" instead of "Train"; amounts stay. H4 gets a neutral name in that city, and I1's activities there use the city's official attraction.
  - **Recommended: `frankfurt`** (FRA, Germany, Europe/Berlin):
    - its airport carries no future flight of the Seed List;
    - it is one hour from Cairo in December, so every D+n date and local time stays easy to follow;
    - it has an official attraction for I1.

    The others were rejected:
    - Riyadh, London and Paris are on F3, F4 and F5's routes;
    - Dubai carries F8 to F11 and the ITN-S02 searches;
    - New York and Tokyo are 7 hours or more from Cairo, and New York would move F7, Tokyo would move EMPTY.
  - The substitution is stored with the seed. It is printed at the top of the kit, in the seed's output, and as the first row of the check. A check run with a different `--second-city` reports a mismatch.
- **Owner:** Member 1 (Team Leader)
- **Status:** confirmed (Team Leader, 2026-12-11)
