# Contract: isHidden and the hide/delete interface for reported content

| | |
|---|---|
| **Status** | Draft by Member 1 (2026-10-30). To be confirmed by **Member 8 (owner)** with **Members 5 and 7** by Tue 10 Nov (work plan v2 §4). |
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
// Proposed: backend/src/common/moderation/moderatable-content.ts (Member 8 adds it in the contract PR)
export interface ModeratableContentService {
  readonly contentType: ContentType;

  /** For POST /api/reports: true if the item exists and the user may see it. */
  isReportable(id: string, userId: string): Promise<boolean>;

  getAuthorId(id: string): Promise<string | null>;

  /** Sets isHidden. 404 if missing. */
  setHidden(id: string, hidden: boolean): Promise<void>;

  /** Admin delete, with the owner's cleanup (see below). 404 if missing. */
  deleteByAdmin(id: string): Promise<void>;
}
```
Member 8's moderation module holds the four implementations in a map keyed by `ContentType`, provided under a shared injection token.

### Cleanup on delete
| Type | Cleanup | Owner |
|---|---|---|
| POST | Delete its comments and likes | Member 8 |
| COMMENT | Decrement the post's `commentCount` and `interactionScore` | Member 8 |
| REVIEW | Recompute the hotel's `ratingAvg` and `ratingCount` | Member 5 |
| ITINERARY | Delete the document. Clones are independent copies and are unaffected (ITN-01) | Member 7 |

In every case, also close the item's open reports.

## 4. To confirm
- [ ] Member 8: endpoint payloads, report statuses and the interface
- [ ] Member 5: the `ModeratableContentService` for REVIEW, and leaving hidden reviews out of the rating
- [ ] Member 7: the `ModeratableContentService` for ITINERARY, and hiding from public search
