# Final evaluation data and scripts (Member 1)

## How it works

The course's evaluation pack (`docs/evaluation/`) lists 81 Seed List rows: accounts, flights, hotels, bookings, itineraries, posts, reports and so on, each with exact data and dates relative to the evaluation day D. `backend/src/eval/` turns that list into data, and gives the Team Leader five commands:

- **seed**: loads the official reference data, then every row. It starts the real NestJS application (without its HTTP server) and calls the same services the API uses. A traveller is registered through `AuthService.register`, a flight is created through `FlightsService.create`, and a booking is held, its policies accepted and paid through `PaymentsService` with the Stripe test card `pm_card_visa`. The booking is then confirmed by `syncPaymentFromStripe`, the webhook's own success code (A-68). So every business rule, audit entry and notification is real.
- **check**: reads the database and prints, for every Seed ID, whether the data is there, and why not when it isn't.
- **re-apply**: re-creates what expires: a 10-minute seat hold, a 15-minute login lock, an inactive session, today's exchange rates. It also has the FX failure demo.
- **reset**: empties the evaluation database except the official reference data and the FX cache, then seeds again with the same D.
- **start**: runs the backend on the evaluation database without editing `.env`.

The seed also writes `eval-kit/` for the evaluator: the accounts and password, the details for what is created live, F7's local and UTC times, the empty search, D, every Stripe PaymentIntent, and the upload test files. It is git-ignored because it holds passwords.

## Key design decisions

- **A separate database, chosen by an env variable.** `EVAL_MONGODB_DB_NAME` must end in `_eval`, differ from the development database and match `--confirm`, and the Stripe key must be a test key. The scripts also check the live connection's database name before writing. This makes the Seed List exact (no extra demo flights, so the EMPTY search really is empty) and makes reset safe: it can only empty a database whose name ends in `_eval`.
- **Real services and real Stripe objects, no fake ids.** Paid bookings go through the hold, policy and payment services. The confirmation uses the webhook's success path after reading the PaymentIntent back from Stripe, which checks the amount, the EGP currency and the booking. Cancelled rows use the cancel services, so their refunds are real Stripe refunds. Expired rows are paid with the declined test card; their hold is aged past 10 minutes, then the real expiry jobs release the inventory and cancel the PaymentIntent in Stripe.
- **History rows are booked normally, then moved into the past (A-70).** The services refuse past dates: a departure in the past (FLT-03), or a check-in in the past (HTL-11). So F6/FB6, HB1 and the eleven RV1 stays are booked and paid on a future date like any booking, then their dates are shifted. Each is moved at least 7 days before the earlier of today and D, and marked Departed or Completed, as the scheduled jobs would. Reviews are then written through `ReviewsService`, so the hotel's average rating is real.
- **U1 to U7 own exactly what their rows say (A-70).** Rows that need an owner the pack doesn't name use twelve extra travellers, T01 to T12: the RV1 reviewers, the P4-P14 authors, and HOLD-F5 and HB3. That keeps U1's and U2's booking lists exactly as the evaluator expects.
- **Reference data is never invented.** The second Egyptian city (Luxor / LXR) is set in one place, `SECOND_CITY`. The seed stops before writing anything if the official files don't have it.
- **Synthetic images in code.** PNG uses Node's zlib. JPEG is a tiny baseline encoder: each 8x8 block is one colour, which any decoder reads. `big.jpg` is a valid JPEG padded past 5 MB. No new npm package and no photo of a real person.

## Questions a TA is likely to ask

**Q1. "Are these payments real?"**
Yes, in Stripe test mode. Each Confirmed booking has a PaymentIntent created by our `PaymentsService` with `pm_card_visa`. Its id is in the kit and visible in the Stripe dashboard. The booking was confirmed only after the PaymentIntent was read back from Stripe and its amount, currency and booking matched (A-68). `npm run check:eval -- --stripe` re-reads every one of them from Stripe.

**Q2. "How did you create bookings in the past if the API refuses past dates?"**
They were booked and paid on a future date through the normal flow, then moved into the past by a direct database update and marked Completed or Departed, as the scheduled jobs would. That is A-70. Only the dates were written directly; the payment, the confirmation and the review are real.

**Q3. "How is the 30-minute inactivity enforced, and how did you prepare S1?"**
Every authenticated request runs `AuthService.authenticate`, which accepts the session only while its `expiresAt` (last request + 30 minutes) is in the future, whatever the 15-minute access token says. Refresh uses the same rule. The re-apply script moves the evaluator's U2 session to "last request 31 minutes ago", so the browser's next request gets 401 `SESSION_EXPIRED`.

**Q4. "Why does cancelling FB3 refund 500, and HB4 450?"**
AL1's and H1's tiers are 7 days = 100%, 3 days = 50%, 1 day = 20%. We take the highest threshold that applies (A-22). FB3 departs on D+5, so on day D there are 4 to 5 whole days left: the 3-day tier, 50% of 1,000. HB4 checks in on D+5, which is 5 days by the hotel's local dates: 50% of 900.

**Q5. "How do you make the FX API fail without showing the key?"**
`FXRATES_API_BASE_URL` is set to a dead address in the terminal before starting the backend; a terminal value wins over `.env`, and the key is never shown. Because the backend only calls the API when today's rates aren't cached, the `FX-STALE` re-apply first marks the cached rates as fetched yesterday. The budget summary then falls back to the cached rates and flags them stale with their date (ITN-18, A-28).

**Q6. "What stops someone from running this against the development database?"**
Four checks before anything is written:
- the name ends in `_eval`;
- `--confirm` matches it;
- it differs from `MONGODB_DB_NAME`;
- the live connection really is that database.

The seed also refuses a database that already has data, and reset re-checks the name on the live connection.

**Q7. "How do you know every row is right?"**
`npm run check:eval` checks each Seed List row against the database. Examples: U1 owns exactly 5 itineraries, 2 posts, 3 flight and 3 hotel bookings; F3 has exactly 1 free seat; I4's entries add up to 4,500 EGP. The e2e test `eval-seed.e2e-spec.ts` runs the seed on the in-memory replica set and expects no MISSING row. It then cancels FB3 and HB4 (500 and 450), re-applies the hold, lock and session, resets, and checks again.

**Q8. "Luxor isn't in the official data. What did you do?"**
We never invent reference data. The seed refuses to run without the official Luxor rows. Until they arrive, `--second-city=frankfurt` uses the official city Frankfurt for every Luxor row (A-72). We chose it because its airport carries none of the pack's future flights, it is one hour from Cairo, and it has an official attraction. Every amount stays the same (I4 4,500 EGP, refunds 500 and 450). The only other row that moves is F6, a departed flight, from CAI -> FRA to CAI -> DXB. The kit and the check both print the substitution.
