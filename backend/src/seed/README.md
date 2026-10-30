# `seed/`: database seed

**Owner: Member 1 (Team Leader). Only the Team Leader runs the seed on Atlas** (CLAUDE.md). Everyone else's tests use the in-memory database.

- `data/reference-data.json`: the official rows of `docs/requirements/Mock Data.xlsx`, exported verbatim by `python -I docs/requirements/scripts/parse_excel.py`. Don't edit by hand.
- `reference-data.seed.ts`: countries, cities, airports and attractions with their **original IDs** as `_id`, plus the IANA time zones (A-01, A-02) and the supported currencies (A-07).
- `demo-data.ts`: the fictional demo catalogue (admins, moderators, users, airlines, routes, hotels, rooms).
- `seed.ts`: `runSeed()`. Upsert-only, never deletes; reruns add only missing flight days (next 60 days) and extend room availability (next 180 days).
- `seed-guard.ts`, `main.ts`: the CLI. It refuses to run without `--confirm=<database name>` and a valid `SEED_PASSWORD`.

```bash
cd backend
npm run seed -- --confirm=travel_booking
```
