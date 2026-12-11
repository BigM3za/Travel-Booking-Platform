// Owner: Member 8. Reports (GEN-09) and admin moderation (GEN-10): types mirroring backend/src/moderation/dto
// and pure helpers for /admin/reports, unit-tested in tests/unit/moderation-utils.test.ts.
import { firstParam, type SearchParams } from '@/lib/api/pagination';

/** GEN-09, A-32: the four reportable (and hideable) content types. */
export type ContentType = 'POST' | 'COMMENT' | 'REVIEW' | 'ITINERARY';
export const CONTENT_TYPES: ContentType[] = ['POST', 'COMMENT', 'REVIEW', 'ITINERARY'];

/** A report's state. CONTENT_HIDDEN / CONTENT_DELETED: closed because an admin hid or deleted the content. */
export type ReportStatus = 'OPEN' | 'DISMISSED' | 'CONTENT_HIDDEN' | 'CONTENT_DELETED';

/** PATCH /api/admin/reports/:id `action`. */
export type ReportAction = 'DISMISS' | 'HIDE' | 'DELETE';

/** POST /api/reports answer (ReportDto). */
export interface Report {
  id: string;
  targetType: ContentType;
  targetId: string;
  reason: string;
  status: ReportStatus;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  resolutionNote?: string;
}

/** GET /api/admin/reports item (AdminReportDto). */
export interface AdminReport extends Report {
  /** id is null for a deactivated reporter. */
  reporter: { id: string | null; name: string };
  /** A short preview of the content; null if it no longer exists. */
  contentPreview: string | null;
}

/** PATCH /api/admin/reports/:id, PATCH /api/admin/content/:type/:id/hide, DELETE /api/admin/content/:type/:id. */
export interface ModerationResult {
  targetType: ContentType;
  targetId: string;
  action: 'REPORT_DISMISSED' | 'CONTENT_HIDDEN' | 'CONTENT_UNHIDDEN' | 'CONTENT_DELETED';
  /** false when the content was already in that state (nothing new is audit-logged). */
  changed: boolean;
  reportsClosed: number;
}

export const CONTENT_LABEL: Record<ContentType, string> = {
  POST: 'Post',
  COMMENT: 'Comment',
  REVIEW: 'Review',
  ITINERARY: 'Itinerary',
};

/** /admin/reports tabs: each is a backend `status` filter. */
export const REPORT_TABS: { status: ReportStatus; label: string }[] = [
  { status: 'OPEN', label: 'Open' },
  { status: 'CONTENT_HIDDEN', label: 'Hidden' },
  { status: 'DISMISSED', label: 'Dismissed' },
  { status: 'CONTENT_DELETED', label: 'Deleted' },
];

export const REPORT_STATUS_BADGE: Record<ReportStatus, { label: string; tone: 'warning' | 'neutral' | 'danger' | 'primary' }> = {
  OPEN: { label: 'Open', tone: 'warning' },
  DISMISSED: { label: 'Dismissed', tone: 'neutral' },
  CONTENT_HIDDEN: { label: 'Content hidden', tone: 'primary' },
  CONTENT_DELETED: { label: 'Content deleted', tone: 'danger' },
};

export interface ReportListState {
  status: ReportStatus;
  targetType?: ContentType;
  page: number;
}

/** /admin/reports?status=&type=&page= (Open and every type when missing or unknown). */
export function readReportListState(params: SearchParams): ReportListState {
  const status = firstParam(params.status)?.toUpperCase();
  const type = firstParam(params.type)?.toUpperCase();
  const page = Number(firstParam(params.page));
  return {
    status: REPORT_TABS.some((tab) => tab.status === status) ? (status as ReportStatus) : 'OPEN',
    targetType: CONTENT_TYPES.includes(type as ContentType) ? (type as ContentType) : undefined,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** The link for a tab or type filter; page 1 and the defaults are left out of the URL. */
export function reportListHref(state: { status: ReportStatus; targetType?: ContentType }): string {
  const params = new URLSearchParams();
  if (state.status !== 'OPEN') params.set('status', state.status.toLowerCase());
  if (state.targetType) params.set('type', state.targetType.toLowerCase());
  const query = params.toString();
  return query ? `/admin/reports?${query}` : '/admin/reports';
}

/** Where an admin can see the reported item in context, when it has a public page of its own. */
export function contentHref(type: ContentType, id: string): string | null {
  if (type === 'POST') return `/blog/${id}`;
  if (type === 'ITINERARY') return `/explore/${id}`;
  return null; // comments and reviews have no page of their own: the preview is shown instead
}

/** The `type` path segment of /api/admin/content/:type/:id. */
export function contentPath(type: ContentType, id: string): string {
  return `/admin/content/${type.toLowerCase()}/${id}`;
}

/** Which moderation buttons a report row offers (GEN-10). */
export function reportRowActions(report: Pick<AdminReport, 'status' | 'contentPreview'>): {
  resolve: boolean;
  hide: boolean;
  unhide: boolean;
  remove: boolean;
} {
  const exists = report.contentPreview !== null && report.status !== 'CONTENT_DELETED';
  return {
    // Open reports are resolved through PATCH /admin/reports/:id (Dismiss / Hide / Delete).
    resolve: report.status === 'OPEN',
    // Closed reports act on the content directly (PATCH or DELETE /admin/content/:type/:id).
    hide: exists && report.status === 'DISMISSED',
    unhide: exists && report.status === 'CONTENT_HIDDEN',
    remove: exists && report.status !== 'OPEN',
  };
}

/** The toast after a moderation action, honest about "nothing changed" (A-806 `changed`). */
export function moderationMessage(result: ModerationResult): string {
  const what = CONTENT_LABEL[result.targetType].toLowerCase();
  const closed = result.reportsClosed > 1 ? ` ${result.reportsClosed} open reports were closed.` : '';
  switch (result.action) {
    case 'REPORT_DISMISSED':
      return 'Report dismissed. The content was not changed.';
    case 'CONTENT_HIDDEN':
      return result.changed ? `The ${what} is now hidden from the public.${closed}` : `The ${what} was already hidden.${closed}`;
    case 'CONTENT_UNHIDDEN':
      return result.changed ? `The ${what} is visible again.` : `The ${what} was already visible.`;
    case 'CONTENT_DELETED':
      return `The ${what} was deleted.${closed}`;
  }
}
