# `eval/`: final evaluation scripts

**Owner: Member 1 (Team Leader). Only the Team Leader runs them**, and only on the evaluation database (`EVAL_MONGODB_DB_NAME`, ending in `_eval`). How to use them: [docs/evaluation/EVALUATION_DAY.md](../../../docs/evaluation/EVALUATION_DAY.md). Why they work this way: [docs/explanations/evaluation.md](../../../docs/explanations/evaluation.md).

| File | What it does |
|---|---|
| `seed-list.ts` | The course's Seed List as data: accounts, airlines, flights, hotels, rooms, dates relative to D, prices in EGP. `SECOND_CITY` (Luxor / LXR) is set here and nowhere else. |
| `eval-plan.ts` | The run's plan: the Seed List with the second city of this run. Default Luxor; `--second-city=<official city id>` substitutes another official city and moves colliding rows (A-72). |
| `eval-config.ts` | Guards (database name, `--confirm`, test-mode Stripe key, password, D not in the past), argument parsing and the D+n calendar. |
| `eval-seed.ts` | `runEvalSeed()`: every Seed List row through the real services, with real Stripe test payments (A-68, A-70). |
| `eval-reapply.ts` | HOLD-F5, U4, S1, FX1, FX-STALE. |
| `eval-check.ts` | `runEvalCheck()`: one row per Seed List row, `OK` / `MISSING` / `MANUAL`. |
| `eval-kit.ts` | Writes `eval-kit/` (git-ignored): accounts, live-creation details, TA values, PaymentIntents, test files. |
| `eval-reset.ts` | Empties the evaluation database except the reference data and the FX cache. |
| `images.ts` | Synthetic PNG and JPEG images and a PDF, generated in code (no photos, no npm package). |
| `cli.ts`, `start-eval.ts` | The `npm run seed:eval`, `check:eval`, `reapply:eval`, `reset:eval` and `start:eval` commands. |

Tests: `test/e2e/eval-seed.e2e-spec.ts` (in-memory replica set, Stripe and FXRatesAPI faked).
