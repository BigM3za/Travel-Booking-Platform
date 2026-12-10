# Member 2 Swagger walkthrough

Student: Ziad Abdou. Use the `member-2` branch (or `develop` after its PR merges). Start with Node 26 and the team leader's local environment configuration; do not run the seed yourself. JWT signing keys must be distinct and at least 32 bytes. Run `npm ci`, `npm run build`, then `npm run start:dev` from `backend/`. Open `http://localhost:3000/api/docs` in the same browser throughout. Cookies are set automatically; never copy JWTs into browser storage.

## Traveller and session flow

1. `POST /api/auth/register`:
   ```json
   { "name": "Ziad Abdou", "email": "ziad.demo@example.com", "password": "Travel2026!", "acceptTerms": true }
   ```
   Expect 201, role USER and no tokens/password fields. Repeat with uppercase email: field-level 400 duplicate error. Try missing consent or a weak password: 400.
2. `POST /api/auth/login` with `{"email":"ziad.demo@example.com","password":"Travel2026!"}`. Expect 200 and account/role details. Browser cookies are httpOnly. `GET /api/auth/me` and `GET /api/users/me` succeed.
3. `PATCH /api/users/me` with `{"name":"Ziad Abdou","phone":"+201001234567","preferredCurrency":"EGP"}`. Expect 200. Try `preferredCurrency: "XYZ"`: 400 and nothing else changes.
   Send `{"phone":null}` to the same endpoint, then call `GET /api/users/me`. The saved profile now omits `phone` and still shows the same name and currency.
4. `GET /api/admin/accounts` while logged in as the traveller: 403. `POST /api/auth/refresh`: 200 with rotated cookies.
5. `PATCH /api/auth/change-password` with `{"currentPassword":"Travel2026!","newPassword":"NewTravel2026!"}`. Expect 200 and cleared cookies. Log in with the new password. The old password/session no longer works.
6. `POST /api/auth/logout`: 200 and both cookies cleared. `GET /api/users/me`: 401.
7. On a dedicated demo account, submit five wrong passwords. The fifth attempt gives 423 with remaining lock time. A correct password is also rejected until 15 minutes have elapsed. Do not lock a shared admin account during the demonstration.

## Administrator flow

Use an existing admin supplied by the team leader; there is no admin registration route.

1. Log in, then `GET /api/admin/accounts?search=ziad&role=USER&page=1&limit=10`.
2. With a real provider ID, `POST /api/admin/moderators`:
   ```json
   {
     "name": "Demo Airline Moderator",
     "email": "airline.demo@example.com",
     "role": "AIRLINE_MODERATOR",
     "moderatorAssignment": { "providerType": "AIRLINE", "providerId": "REPLACE_WITH_A_REAL_AIRLINE_ID" },
     "temporaryPassword": "Temporary2026!"
   }
   ```
   A HOTEL_MODERATOR must have providerType HOTEL. Unknown providers return 404 and mismatched assignments return 400.
3. Log out and log in as that moderator. GET `/auth/me` works; profile, refresh and other endpoints return 403 PASSWORD_CHANGE_REQUIRED. Change the password and log in again to unlock permitted routes.
4. Return to the admin. `POST /api/admin/users/{id}/reset-password` with `{"temporaryPassword":"Reset2026!"}` revokes all target sessions and forces a new password at next login.
5. `PATCH /api/admin/accounts/{id}/suspend`, then try target login: ACCOUNT_SUSPENDED. Reactivate through `/reactivate`; old sessions remain invalid and a new login works. Existing bookings are untouched.
6. `PATCH /api/admin/providers/airline/{id}/deactivate`, then `/reactivate`. Repeat for hotel. Check isActive, assigned moderator notifications and audit entries. Catalogue/search/hold/payment enforcement remains the responsibility of Members 3-6.
7. `GET /api/admin/bookings?type=flight&status=CONFIRMED&sort=startAt&page=1&limit=10`. Omit type to combine flight and hotel bookings. `from`/`to` filter departure/check-in dates, inclusively. Try an inverted range: 400.
8. `GET /api/admin/audit-logs`, optionally filter `action=ACCOUNT_SUSPENDED`. Check creation/reset/status/provider actions and confirm no credentials appear.

## Self-deactivation

Log in as a dedicated traveller. DELETE `/api/users/me` requires `{"confirm":true}`. An upcoming CONFIRMED flight or hotel stay produces 409 UPCOMING_BOOKINGS. After cancellation through the owning booking module, deactivation succeeds and revokes sessions. Login returns ACCOUNT_DEACTIVATED. Published itineraries disappear from public search without changing isHidden. Reactivation is admin-only.

## Automated verification

From `backend/`, with Node 26:

```sh
npm run typecheck
npm run build
npm test -- --runInBand
```

The test helper supplies test-only keys and creates an isolated in-memory replica set. It does not read `.env` or connect to Atlas. Current result: 12 suites, 157 tests passed. Tests simulate time/expiry through isolated records, so the automated checks do not require waiting 15 or 30 minutes.
