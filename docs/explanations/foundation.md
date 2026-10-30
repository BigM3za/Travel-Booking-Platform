# Foundation (Member 1: Team Leader)

This document explains the foundation that Member 1 builds for the other seven members. It grows with each phase:

| Phase | Covers | Status |
|---|---|---|
| 0 | Requirements analysis | Written (this version) |
| 1 | Data model | To come |
| 2 | NestJS skeleton, seed and tests | To come |
| 3 | Shared services | To come |

## Phase 0: Requirements analysis

### How it works, in plain English
The official Excel is the authority for every rule, so the first job was to turn it into something every member can read, search and track.

1. **`docs/requirements/scripts/parse_excel.py`** opens the two Excel workbooks directly. An `.xlsx` file is a zip of XML files, so the script reads it with Python's standard library and nobody has to install anything. It writes:
   - **`requirements.md`**: every row of both sheets (Mandatory: 104, Bonus: 11), verbatim and grouped by module. At the end it reports duplicate IDs and dependency IDs that don't exist.
   - **`reference-data.md`** (top part): the four reference datasets (countries, cities, airports, attractions) with their columns, ID fields, foreign keys, row counts, full contents and integrity checks. Hand-written seeding notes sit below a marker line and survive reruns.
2. **`traceability.md`** has one row per Excel ID: mandatory or optional, endpoints, owner, a short acceptance-criteria summary and status. Owners come from the work plan. IDs the work plan doesn't cover were given the closest owner, marked **(confirmed)** after the Team Leader approved them on 2026-10-30.
3. **`assumptions.md`** lists every ambiguity or contradiction (A-01…) with a proposed interpretation and a status. It ends with the exact corrections the work plan PDF needs (W-01…).

When a member starts work, they read their rows in `traceability.md`, the full text in `requirements.md`, and the assumptions that name their member number.

### Key decisions and why
- **The Excel wins over the PDF and the work plan** (CLAUDE.md). For example, the booking states follow GEN-11 (Pending Payment, Confirmed, Completed, Expired, Cancelled), not the work plan's "held" state (A-05).
- **A script, not hand copying.** If the course staff update the Excel, rerunning the script regenerates `requirements.md` with no copy errors. It uses the standard library only because openpyxl and pandas weren't installed and members shouldn't need Python packages.
- **Deterministic output.** Rerunning on an unchanged Excel produces a byte-identical file, so any diff in a PR means the Excel really changed.
- **Excel IDs in Swagger and commits**, even where the PDF uses an old or different ID (ACC-03, BLG-11, and ITN-09 on the itinerary hotel search). This is so graders can trace every endpoint to an Excel row (A-04).
- **Original reference IDs are kept as natural keys** (`CAI`, `cairo`, `EG`, `att-1`), because graders use these exact records. The one addition is an IANA time zone per airport and city (confirmed), which FLT-02 needs but the dataset lacks (A-01, A-02).
- **"Proposed" is visible everywhere.** Nothing invented is presented as a requirement. Every interpretation is listed with its status, and the Team Leader's decisions are logged at the top of assumptions.md (USD platform currency, time zones, owners, exchange-rate fallback).

### Questions a TA is likely to ask
1. **How do you know you covered every requirement?**
   The parser counts the rows in each sheet (104 + 11). A check script confirms that every Excel ID appears exactly once in `traceability.md`, with the correct mandatory or optional flag.
2. **What do you do when the PDF and the Excel disagree?**
   The Excel wins. Every disagreement is written down in `assumptions.md`. For example, GEN-11's booking states replace the work plan's "held" state, and ITN-18's "use the last cached rates when the API is down" replaces "return an error" (A-28).
3. **The airport dataset has no time zones, so how do you show local flight times (GEN-06)?**
   The seed adds a `timezone` field (for example `Africa/Cairo` for CAI) and keeps every original column and ID unchanged. Times are stored in UTC and converted with the airport's IANA zone.
4. **Some dependencies point to IDs like NEW-05 that don't exist. What did you do?**
   The parser reports them. We inferred their meaning from the rows that reference them (for example NEW-05 is reference data seeding, GEN-12) and recorded that in A-03.
5. **Which requirements aren't in Milestone 1?**
   The UI-only rows: GEN-03, GEN-04 and GEN-14 to GEN-17, plus the redirect part of ACC-10. They are marked "Milestone 2 (frontend)", but their backend parts are still built, such as field-level validation errors and empty list envelopes (A-10). Bonus rows are "Deferred (bonus)".
6. **How are requirements assigned to team members?**
   They follow the work plan. IDs the work plan missed (for example FLT-30, HTL-17, ITN-25) go to the member whose endpoints they affect. The Team Leader confirmed these assignments, and they are marked "(confirmed)".
7. **Why are there endpoints in traceability.md that aren't in the PDF?**
   Some Excel rules need them, for example deactivating a hotel or airline (ACC-15), hiding content (GEN-10) and uploading an airline logo (GEN-08). PDF §8 allows extra endpoints "when justified". Each one is marked "(proposed)".
