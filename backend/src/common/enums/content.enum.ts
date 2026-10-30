// Owner: Member 1 (shared). Used by Members 5, 7 and 8 (docs/contracts/content-moderation.md).

/** ITN-01, ITN-20: itineraries are private by default. */
export enum Visibility {
  PUBLIC = 'PUBLIC',
  PRIVATE = 'PRIVATE',
}

/** BLG-01: only PUBLISHED posts are public. */
export enum PostStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}

/** GEN-09, A-32: the four reportable (and hideable) content types. */
export enum ContentType {
  POST = 'POST',
  COMMENT = 'COMMENT',
  REVIEW = 'REVIEW',
  ITINERARY = 'ITINERARY',
}

/** GEN-10: a report stays OPEN until an admin dismisses it, hides the content or deletes it. */
export enum ReportStatus {
  OPEN = 'OPEN',
  DISMISSED = 'DISMISSED',
  CONTENT_HIDDEN = 'CONTENT_HIDDEN',
  CONTENT_DELETED = 'CONTENT_DELETED',
}

/** ITN-14: the four budget categories. Intercity transport is a separate TransportCost (ITN-16). */
export enum BudgetCategory {
  FOOD = 'FOOD',
  ACCOMMODATION = 'ACCOMMODATION',
  IN_CITY_TRANSPORT = 'IN_CITY_TRANSPORT',
  ACTIVITIES = 'ACTIVITIES',
}
