// Owner: Member 1. GEN-01: pure helpers for notifications, unit-tested in tests/unit/notifications-link.test.ts.
import type { Notification } from '@/lib/api/types';

/**
 * The page for a notification's resource, or null when there is no page for it. The backend links bookings,
 * flights (schedule change or cancellation), refunds and accounts; refunds are shown on their booking's page,
 * which the notification does not name, and account changes have no page, so those two show without a link.
 * The resource id is encoded so a malformed id can never change the path.
 */
export function notificationHref(link: Notification['link']): string | null {
  if (!link || typeof link.resourceId !== 'string' || link.resourceId.length === 0) return null;
  const id = encodeURIComponent(link.resourceId);
  switch (link.resourceType) {
    case 'FLIGHT_BOOKING':
      return `/bookings/flights/${id}`;
    case 'HOTEL_BOOKING':
      return `/bookings/hotels/${id}`;
    case 'FLIGHT':
      return `/flights/${id}`;
    default:
      return null;
  }
}

/** The bell's badge text: nothing at 0, the number up to 99, then "99+" so it fits. */
export function unreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? '99+' : String(Math.floor(count));
}

/** Fired in the browser after "Mark as read", so the header bell reloads its count without a page load. */
export const NOTIFICATIONS_CHANGED_EVENT = 'notifications:changed';
