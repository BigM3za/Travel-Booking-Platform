# Reports & Admin Moderation (Member 8)

**Module:** `backend/src/moderation/` (plus the POST and COMMENT handlers in `backend/src/blog/blog-moderation.ts`)
**Requirements:** GEN-09, GEN-10, GEN-07 (Member 8's audit entries)
**Assumptions:** A-32, A-33, A-806 · **Contract:** `docs/contracts/content-moderation.md`
**Status:** done for posts and comments. Reviews (Member 5) and itineraries (Member 7) plug in when their owners register a handler (contract §5); until then they answer `501 CONTENT_TYPE_NOT_AVAILABLE`.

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
