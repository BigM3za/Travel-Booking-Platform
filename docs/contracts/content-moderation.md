# Contract: isHidden and the hide/delete interface for reported content

| | |
|---|---|
| **Status** | Draft by Member 1 (2026-10-30). Implemented by **Member 8 (owner)** on 2026-11-12 (§2, §3 and POST/COMMENT); **Member 5** registered REVIEW in PR #30; **Member 7** registered ITINERARY in this change (A-62). |
| **Requirements** | GEN-09, GEN-10, GEN-07, ACC-12, HTL-24, ITN-21, BLG-02, BLG-09, A-32, A-33, A-49, A-50 |

## 1. Content types and fields
| `ContentType` | Collection (owner) | Author field | Hide flag |
|---|---|---|---|
| POST | `posts` (Member 8) | `authorId` | `isHidden` |
| COMMENT | `comments` (Member 8) | `authorId` | `isHidden` |
| REVIEW | `reviews` (Member 5) | `userId` | `isHidden` |
| ITINERARY | `itineraries` (Member 7) | `ownerId` | `isHidden` |

**Visibility rule (GEN-10):** hidden content is visible only to its author and to admins. Every public list, search, detail and count excludes `isHidden: true`. That covers:
- posts, tags, search and author pages (Member 8)
- a hotel's reviews (Member 5)
- public itinerary search and details (Member 7)

Hidden reviews are also left out of `ratingAvg` and `ratingCount` (A-49).

**Separate from deactivated authors (ACC-12, A-50):** when a user deactivates their account, their posts and public itineraries are hidden by filtering on the author's status, not by setting `isHidden`. That way an admin's moderation decision and the user's account status never overwrite each other. Their comments and reviews stay visible, with the author shown as "Deleted user".

## 2. Endpoints (Member 8)
- `POST /api/reports`: `{ targetType, targetId, reason }`. The target must exist and be visible to the reporter. One report per user per item (unique index), otherwise 409.
- `GET /api/admin/reports`: filter by status and type, paginated.
- `PATCH /api/admin/reports/:id`: `{ action: DISMISS, HIDE or DELETE, note? }`. This resolves the report, and HIDE or DELETE also act on the content.
- `PATCH /api/admin/content/:type/:id/hide`: `{ hidden: true or false }`. Hides or unhides directly (confirmed 2026-10-30).
- `DELETE /api/admin/content/:type/:id`: deletes directly.

When content is hidden or deleted, every OPEN report about that item is closed with the matching status. Every action writes an audit entry: CONTENT_HIDDEN, CONTENT_UNHIDDEN, CONTENT_DELETED or REPORT_DISMISSED (A-33).

## 3. The interface (Members 5, 7 and 8 implement it for their types)
```ts
// backend/src/moderation/moderatable-content.ts (kept in Member 8's module instead of common/, so no shared file changes)
export interface ModeratableContentService {
  readonly contentType: ContentType;

  /** For POST /api/reports: true if the item exists and the user may see it. */
  isReportable(id: string, userId: string): Promise<boolean>;

  getAuthorId(id: string): Promise<string | null>;

  /**
   * Sets isHidden. 404 if missing. Returns true only if the flag actually changed: use a conditional update
   * ({ _id, isHidden: !hidden }) so that when two admins act at once exactly one gets true (changed 2026-11-15
   * after the PR #21 review; only that one writes the audit entry).
   */
  setHidden(id: string, hidden: boolean): Promise<boolean>;

  /** Admin delete, with the owner's cleanup (see below). 404 if missing. */
  deleteByAdmin(id: string): Promise<void>;
}
```
Member 8's moderation module holds the implementations in `ModerationRegistry`, a map keyed by `ContentType`. Each owner registers theirs once at startup (§5). Until a type is registered, every report or moderation request for it answers `501 CONTENT_TYPE_NOT_AVAILABLE`, so nothing is faked.

### Cleanup on delete
| Type | Cleanup | Owner |
|---|---|---|
| POST | Delete its comments and likes | Member 8 |
| COMMENT | Decrement the post's `commentCount` and `interactionScore` | Member 8 |
| REVIEW | Recompute the hotel's `ratingAvg` and `ratingCount` | Member 5 |
| ITINERARY | Delete the document. Clones are independent copies and are unaffected (ITN-01) | Member 7 |

In every case, also close the item's open reports.

## 4. To confirm
- [x] Member 8: endpoint payloads, report statuses and the interface (implemented 2026-11-12; A-806)
- [x] Member 5: the `ModeratableContentService` for REVIEW, and leaving hidden reviews out of the rating (PR #30)
- [x] Member 7: the `ModeratableContentService` for ITINERARY, and hiding from public search (GEN-09/GEN-10; handler registration follows the `ModuleRef` pattern used by `ReviewModeration`)

## 5. How Members 5 and 7 plug in (about 30 lines each)

1. In your module folder, add a class that implements the interface and registers itself:
   ```ts
   // e.g. backend/src/hotels/review-moderation.ts (Member 5)
   import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
   import { ContentType } from '../common/enums';
   import { ModeratableContentService, ModerationRegistry } from '../moderation/moderatable-content';

   @Injectable()
   export class ReviewModeration implements ModeratableContentService, OnModuleInit {
     readonly contentType = ContentType.REVIEW;
     constructor(private readonly registry: ModerationRegistry /*, your models and services */) {}
     onModuleInit() { this.registry.register(this); }

     async isReportable(id: string, userId: string) { /* exists, and visible to this user */ }
     async getAuthorId(id: string) { /* review.userId as string, or null */ }
     async setHidden(id: string, hidden: boolean) { /* conditional update on isHidden: !hidden; if it changed, recompute ratingAvg/ratingCount (A-49) and return true; already in that state → false; missing → 404 */ }
     async deleteByAdmin(id: string) { /* delete; recompute the rating; 404 if missing */ }
     async preview(id: string) { /* optional: the first 100 characters of the text */ }
   }
   ```
2. In your module: `imports: [..., ModerationModule]` and `providers: [..., ReviewModeration]`.
3. Closing the item's reports and writing the audit entries is done by Member 8's `ReportsService`; your handler only acts on your own collection.
4. Check: `POST /api/reports` with `targetType: "REVIEW"` or `"ITINERARY"` uses its registered handler; a missing target answers 404. The POST and COMMENT handlers in `backend/src/blog/blog-moderation.ts` are complete examples.
