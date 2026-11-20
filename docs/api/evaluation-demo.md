# Evaluation demo: the whole platform from Swagger

Owner: Member 1 (Team Leader). This is the order to show Milestone 1 in Swagger UI. Every step lists the endpoint, an example body and the answer to expect. Steps 1 to 7 were run end to end on the seeded demo data with real cookie logins (2026-11-20). Payment steps need Stripe test mode (step 3.3).

Deeper walkthroughs per module: [accounts-demo.md](accounts-demo.md) (Member 2) and the "Questions a TA may ask" sections in `docs/explanations/`.

## 0. Before the session
- From `backend/`: `npm ci`, `npm run build`, `npm run start:prod`. Open `http://localhost:3000/api/docs`.
- The Team Leader has reseeded Atlas (README section 6). Every demo account uses the seed password (the Team Leader has it).
- For payments: `stripe listen --events "payment_intent.succeeded,payment_intent.payment_failed,refund.updated" --forward-to localhost:3000/api/payments/webhook` runs in a second terminal, and its `whsec_...` is in `STRIPE_WEBHOOK_SECRET`.
- Swagger keeps the login cookie per browser. **Use one browser window (or a private window) per role** so you can switch between the user, the moderators and the admin without logging out.
- "Try it out" pre-fills values that work as they are: search dates are 10 days after the server started, and no filter is pre-set that would hide the seeded data.
- Dates: `D` below means a date about 10 days from today (`YYYY-MM-DD`). The seed has flights for the next 60 days and rooms for the next 180.

| Role | Email |
|---|---|
| User | `user1@travel.test` (Sara Demo), `user2@travel.test` (Omar Demo) |
| Admin | `admin1@travel.test` |
| Airline moderator | `mod.spx@travel.test` (Sphinx Air) |
| Hotel moderator | `mod.nile-garden@travel.test` (Nile Garden Hotel, Cairo) |

## 1. Reference data and guests (GEN-12, FLT-02, ACC-10)
1. `GET /api/countries`, `GET /api/cities?countryCode=EG`, `GET /api/airports`, `GET /api/currencies`: 200, official IDs (`EG`, `cairo`, `CAI` with `Africa/Cairo`). Lists use the envelope `{ items, page, limit: 10, total, totalPages }` (GEN-05).
2. Without logging in, `POST /api/flight-bookings/hold` with `{}`: **401** in the standard error shape `{ statusCode, error, code, message, path, timestamp }`.

## 2. Accounts (ACC-01 to ACC-19)
1. `POST /api/auth/register` `{ "name": "Demo Grader", "email": "grader@example.com", "password": "Travel2026!", "acceptTerms": true }`: 201, no token in the body. Weak password, missing consent or `"role": "ADMIN"`: 400 with field errors.
2. `POST /api/auth/login` `{ "email": "user1@travel.test", "password": "<seed password>" }`: 200 with the role; the tokens are only httpOnly cookies. `GET /api/auth/me`: 200.
3. Lockout, logout, refresh, change password, profile and admin account screens: follow [accounts-demo.md](accounts-demo.md).

## 3. Flights: search, hold, passengers, policies, payment (FLT-11 to FLT-26, PAY-01 to PAY-03)
Logged in as `user1`.
1. `GET /api/flights/search?from=CAI&to=DXB&departureDate=D&adults=1&sort=price`: 200, `outbound.items` with local and UTC times, `fromPrice` and cabins. Add `returnDate` for a round trip, `minPrice`/`maxPrice` (min > max is 400), `cabinClass=BUSINESS`, `sort=duration`.
2. `GET /api/flights/{flightId}` (take `SPX101`): 200 with cabins, seats remaining, baggage and the airline's cancellation policy (FLT-17).
3. `POST /api/flight-bookings/hold`:
   ```json
   { "tripType": "ONE_WAY", "segments": [{ "flightId": "{flightId}", "cabinId": "{cabinId}" }], "passengerCounts": { "adults": 1, "children": 0, "infants": 0 } }
   ```
   201, `status: PENDING_PAYMENT`, held for 10 minutes (FLT-22). Seats drop by 1 in the moderator view (step 6).
4. `POST /api/flight-bookings`:
   ```json
   { "bookingId": "{bookingId}", "passengers": [{ "type": "ADULT", "fullName": "Sara Demo", "dateOfBirth": "1995-04-15", "documentNumber": "A12345678", "extraBags": [{ "weightKg": 20 }] }] }
   ```
   200, the bag fee is added to the total (FLT-19). `GET /api/flight-bookings/{bookingId}`: the summary before payment (FLT-21).
5. `POST /api/payments` `{ "bookingType": "FLIGHT", "bookingId": "{bookingId}", "paymentMethodId": "pm_card_visa" }` **before** accepting the policies: **409 `POLICIES_NOT_ACCEPTED`** (PAY-02).
6. `GET /api/bookings/FLIGHT/{bookingId}/policies`, then `POST /api/bookings/FLIGHT/{bookingId}/accept-policies` `{ "accepted": true }`: 200 with `acceptedAt` and the policy snapshot.
7. `POST /api/payments` again with `pm_card_visa`: the Stripe test PaymentIntent is created. Stripe sends the webhook (signature checked on the raw body), and only then does `GET /api/flight-bookings/{bookingId}` show `CONFIRMED` with a reference (FLT-23). `GET /api/notifications` shows "Flight booking confirmed".
   - With `pm_card_chargeDeclined` the booking stays `PENDING_PAYMENT`, a "Payment failed" notification arrives, and `POST /api/payments/{paymentId}/retry` is allowed until the hold expires.
8. `GET /api/flight-bookings/{bookingId}/e-ticket`: the PDF e-ticket (local and UTC times).
9. `POST /api/flight-bookings/{bookingId}/cancel` `{ "confirm": false }`: the refund preview from the FLT-09 tiers. Then `{ "confirm": true, "expectedRefundAmount": <amount>, "expectedRefundPercent": <percent> }`: `CANCELLED`, seats returned, refund created (`GET /api/refunds/{refundId}`, PAY-03).
10. `GET /api/flight-bookings`: grouped Upcoming / Past / Cancelled; `?status=EXPIRED` lists expired holds (FLT-25).

## 4. Hotels (HTL-11 to HTL-24)
Logged in as `user1`.
1. `GET /api/hotels/search?cityId=cairo&checkIn=D&checkOut=D+2&guests=2&rooms=1&sort=price`: 200 (Nile Garden Hotel). Add `minPrice`, `maxPrice`, `minRating`.
2. `GET /api/hotels/{hotelId}?checkIn=D&checkOut=D+2`: profile, policies, rating and available rooms (HTL-02). `GET /api/hotels/{hotelId}/rooms/available?checkIn=D&checkOut=D+2`: each room with its total stay price (HTL-15).
3. `POST /api/hotel-bookings`:
   ```json
   { "hotelId": "{hotelId}", "checkIn": "D", "checkOut": "D+2", "rooms": [{ "roomId": "{roomId}", "adults": 2 }] }
   ```
   201, `PENDING_PAYMENT` for 10 minutes, all rooms in one transaction (HTL-16, HTL-18).
4. `GET /api/bookings/HOTEL/{id}/policies`, `POST /api/bookings/HOTEL/{id}/accept-policies` `{ "accepted": true }`, then `POST /api/payments` with `"bookingType": "HOTEL"` as in step 3.7 (HTL-17).
5. `POST /api/hotel-bookings/{id}/cancel` `{ "confirm": false }`: the refund preview from the HTL-10 tiers. Then `{ "confirm": true, "expectedRefundAmount": <amount>, "expectedRefundPercent": <percent> }`: the whole reservation is `CANCELLED`, its rooms are released and the refund is created (HTL-21, A-600). A stale quote gives **409 `REFUND_QUOTE_CHANGED`**.
6. Reviews (HTL-23, HTL-24) need a Completed stay (after check-out). Show `GET /api/hotels/{hotelId}/reviews`, and the 409 when reviewing a stay that isn't Completed: `POST /api/hotel-bookings/{id}/review` `{ "rating": 5, "text": "Lovely staff." }`.

## 5. Itineraries (ITN-01 to ITN-26)
Logged in as `user1`.
1. `POST /api/itineraries` `{ "title": "Cairo and Dubai", "countries": ["EG", "AE"], "startDate": "D" }`: 201, `PRIVATE`.
2. `POST /api/itineraries/{id}/days` `{ "cityId": "cairo", "notes": "Pyramids" }`, then `{ "cityId": "dubai" }`: days numbered with dates from the start date, grouped by city (ITN-05, ITN-09). Try `PATCH /api/itineraries/{id}/days/reorder` and `DELETE /api/itineraries/{id}/days/{dayId}`: renumbering and new dates (ITN-07, ITN-08).
3. `POST /api/itineraries/{id}/days/{dayId}/activities` `{ "name": "Giza Pyramids Guided Tour", "time": "08:30" }` and `POST /api/itineraries/{id}/days/{dayId}/budgets` `{ "category": "FOOD", "amount": 35.5, "currency": "EUR" }`.
4. `GET /api/itineraries/{id}/budget-summary`: totals converted to the user's preferred currency (EGP for user1) with the rate date (ITN-18).
5. `GET /api/itineraries/{id}/hotels?group=1&guests=2&rooms=1` (ITN-25) and `GET /api/itineraries/{id}/flights?from=LHR` (ITN-26).
6. `PATCH /api/itineraries/{id}` `{ "visibility": "PUBLIC" }`, then as a guest `GET /api/itineraries/public/search?q=Cairo`. As `user2`: `POST /api/itineraries/{id}/clone` gives a private, independent copy (ITN-21).
7. As `user2`: `POST /api/reports` `{ "targetType": "ITINERARY", "targetId": "{id}", "reason": "Spam" }`. As `admin1`: `PATCH /api/admin/content/itinerary/{id}/hide` `{ "hidden": true }`. The guest search no longer lists it, while its owner and admins still see it (GEN-09, GEN-10, A-62).

## 6. Moderators (FLT-01 to FLT-30, HTL-01 to HTL-08)
1. As `mod.spx`: `GET /api/flights/{flightId}/bookings` (bookings and seats remaining per cabin) and `GET /api/flights/{flightId}/passengers/export` (CSV) (FLT-29).
2. `POST /api/flights` `{ "flightNumber": "SPX900", "departureAirport": "CAI", "arrivalAirport": "DXB", "departureLocal": "DT08:00", "arrivalLocal": "DT12:30" }` and `POST /api/flights/{id}/cabins` `{ "cabinClass": "ECONOMY", "seatsTotal": 5, "price": 150, "freeBags": 1, "maxBagKg": 23 }` (FLT-03, FLT-04). Same airports or arrival before departure: 400.
3. `PATCH /api/flights/{id}` with a new `departureLocal`/`arrivalLocal`: passengers with Confirmed bookings get a notification (FLT-05). `POST /api/flights/{id}/cancel`: Confirmed bookings are cancelled with a 100% refund and holds released (FLT-06).
4. Another airline's flight: 403. As `mod.nile-garden`: `GET /api/hotels/{hotelId}/reservations` (HTL-22) and `GET /api/hotels/{hotelId}/availability?from=D&to=D+2` (Available / Booked / Blocked per night, HTL-08). Rooms, ranges and blocks: `POST /api/hotels/{id}/rooms`, `PATCH /api/hotels/{id}/rooms/{roomId}/availability`.

## 7. Blog and moderation (BLG-01 to BLG-12, GEN-09, GEN-10, GEN-07)
1. As `user1`: `POST /api/posts` `{ "title": "Three days in Cairo", "body": "We started at the pyramids at sunrise.", "tags": ["egypt"], "status": "PUBLISHED" }`: 201.
2. As `user2`: `POST /api/posts/{id}/comments` `{ "body": "Great tips!" }`, `POST /api/posts/{id}/like` (a second like: **409 `ALREADY_LIKED`**), `POST /api/reports` `{ "targetType": "POST", "targetId": "{id}", "reason": "Spam: only advertises a shop." }` (a second report: **409 `ALREADY_REPORTED`**).
3. As a guest: `GET /api/posts?q=cairo`, `GET /api/tags/egypt/posts`, `GET /api/authors/{userId}`.
4. As `admin1`: `GET /api/admin/reports`, then `PATCH /api/admin/reports/{reportId}` `{ "action": "HIDE", "note": "Advertising" }`. The guest now gets 404 for the post. `GET /api/admin/audit-logs` shows `CONTENT_HIDDEN` (GEN-07). `GET /api/admin/bookings` lists every flight and hotel booking (ACC-17).

## 8. What Swagger can't show, and where it is proven
| Rule | Test |
|---|---|
| 20 parallel holds on 5 seats give exactly 5 bookings (FLT-22) | `test/e2e/flight-booking-hold.e2e-spec.ts` |
| Two users booking the same room in parallel: exactly one wins; a multi-room booking rolls back completely (HTL-16, HTL-18) | `test/e2e/hotel-bookings.e2e-spec.ts` |
| Hold expiry releases inventory (job plus check on access) | `flight-booking-hold`, `hotel-bookings`, `payments` e2e specs |
| Webhook with a bad signature is rejected; confirmed only after verified payment | `test/e2e/payments.e2e-spec.ts` |
| No route answers 500 to malformed input, for any role | `test/e2e/robustness.e2e-spec.ts` |

Run everything with `cd backend && npm test`.
