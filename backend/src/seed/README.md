# `seed/`: database seed

**Owner: Member 1 (Team Leader). Only the Team Leader runs the seed on Atlas** (CLAUDE.md). Everyone else's tests use the in-memory database.

- `data/reference-data.json`: the official rows of `docs/requirements/Mock Data.xlsx`, exported verbatim by `python -I docs/requirements/scripts/parse_excel.py`. Don't edit by hand.
- `reference-data.seed.ts`: countries, cities, airports and attractions with their **original IDs** as `_id`. Each airport's `timezone` is the official `time_zone` column (A-01), and the seed stops before writing anything if one is blank or invalid. Each city takes its airport's zone (A-02). Also the supported currencies (A-07). Refreshed with `$set` on every run.
- `demo-data.ts`: the fictional demo catalogue (admins, moderators, users, airlines, routes, hotels, rooms).
- `seed.ts`: `runSeed()`. Upsert-only, never deletes. Reference data is refreshed; demo data is inserted only when missing (`$setOnInsert`), so reruns add only missing flight days (next 60 days) and extend room availability (next 180 days).
- `seed-guard.ts`, `main.ts`: the CLI. It refuses to run without `--confirm=<database name>` and a valid `SEED_PASSWORD`.

```bash
cd backend
npm run seed -- --confirm=travel_booking
```
