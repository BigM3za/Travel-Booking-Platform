# Reports & Admin Moderation (Member 8)

**Module:** `backend/src/moderation/` (plus the POST and COMMENT handlers in `backend/src/blog/blog-moderation.ts`)
**Requirements:** GEN-09, GEN-10, GEN-07 (Member 8's audit entries)
**Assumptions:** A-32, A-33, A-806 (backend); A-807 to A-809 (frontend) · **Contract:** `docs/contracts/content-moderation.md`
**Status:** backend done for all four content types: posts and comments (Member 8), reviews (Member 5, `backend/src/hotels/review-moderation.ts`) and itineraries (Member 7, `backend/src/itineraries/itinerary-moderation.ts`) are registered. Frontend (Milestone 2): the shared `ReportButton` and `/admin/reports` are done; see the last section.

---

## 1. How it works, in plain English

**Users report.** A logged-in traveller sends `POST /api/reports` with what they're reporting (`targetType`: POST, COMMENT, REVIEW or ITINERARY), its id and a reason. Each user can report each item only once. You can't report your own content, or content you can't see.

**Admins work the queue.** `GET /api/admin/reports` shows open reports, newest first, with who reported them and a short preview of the content. For each one, the admin calls `PATCH /api/admin/reports/:id` with an action:
- `DISMISS`: the report was wrong. It's closed; the content stays.
- `HIDE`: the content is hidden. Only its author and admins still see it. Every open report about it is closed.
- `DELETE`: the content is deleted, with its cleanup (a post takes its comments, likes and images with it). Every open report about it is closed.

**Admins can also act directly**, without a report: `PATCH /api/admin/content/:type/:id/hide` with `{ "hidden": true }` or `false`, and `DELETE /api/admin/content/:type/:id`.

**Everything an admin does is written to the audit log**: `REPORT_DISMISSED`, `CONTENT_HIDDEN`, `CONTENT_UNHIDDEN` or `CONTENT_DELETED`, with who did it, when, and on what. Member 2's `GET /api/admin/audit-logs` lists the entries.

## 2. Key design decisions and why

1. **One module, four owners: a registry.** Posts and comments are mine, reviews are Member 5's, itineraries are Member 7's. Instead of my code reaching into their collections, each owner writes a small class (`ModeratableContentService`) that knows how to check, hide and delete their own content, and registers it with `ModerationRegistry` at startup. My module only orchestrates: it checks the report, calls the right handler, closes reports and writes the audit log.
2. **No faking for missing types.** If a type's owner hasn't registered yet, the API says so with `501 CONTENT_TYPE_NOT_AVAILABLE` rather than pretending to hide something.
3. **One report per user per item: a unique index** on `{ reporterId, targetType, targetId }`. Like the likes, this holds even under parallel requests; the test sends 5 at once and exactly 1 succeeds.
4. **Hidden ≠ deleted ≠ deactivated.** Hidden content keeps existing and can be unhidden; deleted content is gone; a deactivated author's content is filtered by account status (A-50). Three separate mechanisms, so one never undoes another.
5. **Counters stay right when a comment is hidden.** A post's `commentCount` counts visible comments. Hiding lowers it, unhiding raises it, and only an actual change touches it, so hiding twice doesn't lower it twice.
6. **A report can be resolved once.** The status change is a conditional update (`status: OPEN`), so if two admins click at the same time, the second gets `409 REPORT_ALREADY_RESOLVED`.
6b. **One audit entry per real change.** Hiding uses a conditional update ("set hidden only if it isn't hidden yet"), and each handler reports whether it actually changed anything. Only that request writes the `CONTENT_HIDDEN` entry, so five admins clicking at once leave exactly one entry, and the response tells the others `changed: false`.
7. **No dangling reports.** When content disappears, whether an admin deleted it or the author did, its open reports are closed, including reports on the comments of a deleted post.

## 3. Questions a TA is likely to ask

**Q1. How do you guarantee a user reports an item only once?**
A unique MongoDB index on `{ reporterId, targetType, targetId }`. The database itself rejects the second insert, which we answer with `409 ALREADY_REPORTED`. A check-then-insert in code could let two parallel requests through; the index can't. The concurrency test proves it.

**Q2. Who can see hidden content?**
Only its author and admins (GEN-10). Every public query filters `isHidden: false`. The post page lets the author and admins through, and the comment list shows a hidden comment only to its author and admins.

**Q3. What happens to the other reports when an admin hides something?**
All open reports about the same item are closed with status `CONTENT_HIDDEN`, so admins don't handle the same item twice. The response says how many were closed.

**Q4. Is every admin action logged? Where? Can the log get duplicates?**
Yes. Each one writes one entry through the shared `AuditLogService` (GEN-07, A-33): the admin's id and role, the action, the content type and id, and details such as the note and the report id. The log is append-only. No duplicates: hiding is a conditional update, so if two admins hide the same item at the same moment, only the one that actually changed it writes an entry.

**Q5. How does moderation work for hotel reviews and itineraries if they belong to other members?**
Through the interface in `moderatable-content.ts`. Members 5 and 7 each register a handler for their type (contract §5 shows the exact code). Until they do, those types answer 501. Reviews need Member 5's handler in particular, because hiding a review must also recompute the hotel's rating (A-49), which is their logic.

**Q6. Can an admin undo a hide?**
Yes: `PATCH /api/admin/content/:type/:id/hide` with `{ "hidden": false }`. It's logged as `CONTENT_UNHIDDEN`. A deletion can't be undone.

**Q7. Why can't a user report their own post?**
There's nothing to moderate: they can edit or delete it themselves. Blocking it keeps the admin queue clean (A-806).

**Q8. How did you test it?**
`backend/test/e2e/moderation.e2e-spec.ts` has 19 end-to-end tests, including 5 admins hiding the same post (and the same comment) at once, which gives exactly one change, one audit entry and a comment count lowered once. They cover: reporting rules and the concurrency test, the admin queue and its access rules, dismiss/hide/delete with the reports they close and the audit entries they write, comment counters, and the 501 for types that aren't registered yet.

---

## Frontend: the report button and `/admin/reports` (Milestone 2)

**Code:** `frontend/components/moderation/` (`report-button.tsx`, `report-actions.tsx`, `moderation-utils.ts`), `frontend/app/admin/reports/`
**Tests:** `frontend/tests/unit/moderation-utils.test.ts` (npm test); the second test in `frontend/e2e/blog.spec.ts` (report → admin hides → the post is gone from the public page but its author still sees it)

### How it works, in plain English

- **Reporting (GEN-09).** `ReportButton` is one shared component. Member 8 puts it on posts and comments, Member 5 on hotel reviews (`components/hotels/hotel-reviews.tsx`) and Member 7 on public itineraries (`app/explore/[id]/page.tsx`). Each passes `targetType`, `targetId` and `ownerId`. Clicking it opens a dialog that asks for a reason (required, at most 500 characters) and sends `POST /api/reports`.
  - Guests are sent to `/login?returnTo=<this page>` first.
  - Staff accounts don't see the button (they moderate instead), and nobody sees it on their own content.
  - A second report of the same item gets the backend's `ALREADY_REPORTED` message, and the button then reads "Reported".
- **The queue (GEN-10).** `/admin/reports` is server-rendered for admins only (the admin layout and `requireRole('ADMIN')`, and the backend checks again). It has four tabs by report status (Open, Hidden, Dismissed, Deleted) and a content-type filter, all kept in the URL. Each report shows the content type, the reporter, when it was reported, the reason and a preview of the content, plus a link for posts and itineraries.
- **Actions.**
  - An open report can be dismissed, or its content hidden or deleted, through `PATCH /api/admin/reports/:id`, with an optional note that goes into the audit log.
  - A closed report can still act on the content directly: unhide it (Hidden tab), hide it (Dismissed tab) or delete it (`PATCH /api/admin/content/:type/:id/hide`, `DELETE /api/admin/content/:type/:id`).
  - Every action asks for confirmation first (GEN-03).
  - The toast says what really happened, including "was already hidden" when the backend answers `changed: false` (A-806).
- **Hidden content disappears at once.** Post pages, author pages and public itinerary pages are cached (ISR). After a hide or delete, the admin's browser calls the `revalidateBlogPages` server function, which clears the cached copy, so the next visitor no longer sees it (A-808).

### Key design decisions and why

1. **One shared button, not four.** Members 5 and 7 needed the same behaviour (login, reason, errors, "already reported"). One component means one place to fix, and the same experience everywhere.
2. **The button hides itself only as a convenience.** Hiding it for staff and on your own content avoids confusing errors, but the backend still refuses those cases (`403` for staff roles, `400 CANNOT_REPORT_OWN_CONTENT`), so the rule doesn't depend on the UI (GEN-13).
3. **Tabs by report status, not by "is the content hidden now".** `GET /api/admin/reports` doesn't return the content's current state, so the Hidden tab lists reports closed by hiding. If the content was unhidden since, the backend's `changed: false` makes the page say so instead of pretending something changed (A-809).
4. **SSR with state in the URL.** The queue changes with every report and decision, so it is read fresh on every request with the admin's cookies; tab, type and page are in the URL so a filtered view can be shared and refreshed. After an action, `router.refresh()` reloads the server view.
5. **Cache refresh only after the backend agrees.** The page clears the public cache only after the moderation call succeeded, and the server function accepts only well-formed ids from a signed-in account; the itinerary and all-authors options are for admins only (A-808).

### Questions a TA is likely to ask (frontend)

**Q9. Why is `/admin/reports` SSR and not ISR or client-rendered?**
It is private (admins only) and changes constantly, so it can never be cached, and the server checks the role before sending anything. Server rendering with the filters in the URL also means "Try again", refresh and shared links all show the same view.

**Q10. The post page is cached for 60 seconds. Does a hidden post stay visible that long?**
No. After the hide succeeds, the admin's browser calls a server function that runs `revalidatePath` for that post (and the author pages, or `/explore/<id>` for an itinerary). The next request renders the page again, the backend answers 404, and the visitor sees "Post not found". The Playwright test checks exactly this.

**Q11. What stops a moderator or an admin from reporting?**
The button isn't shown to them, but the real guard is the backend: `POST /api/reports` is `@Roles(USER)`, so any other role gets 403 even if they call the API directly.

**Q12. How does the admin unhide something?**
On the Hidden tab, "Unhide" calls `PATCH /api/admin/content/:type/:id/hide` with `hidden: false` after a confirmation. It writes a `CONTENT_UNHIDDEN` audit entry; it doesn't reopen the reports.

