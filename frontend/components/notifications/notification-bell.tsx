'use client';
// Owner: Member 1. GEN-01: the bell in the header for every logged-in role, with the unread count, linking to
// /notifications. The count is GET /api/notifications' `unreadCount` (all unread, not just one page). It is
// reloaded on every page change, when the tab gets focus again, and after "Mark as read"; there is no timer.
//
// The request uses auth 'probe': a background count must never log the user out or move them to another page.
// A failed request keeps the last count (or none): the bell still links to the page, which shows any error.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { cx } from '@/components/ui/cx';
import { apiClient } from '@/lib/api/api-client';
import type { NotificationPage } from '@/lib/api/types';
import { NOTIFICATIONS_CHANGED_EVENT, unreadBadge } from './notification-link';

/** The user's unread count, or null when it could not be read (the bell then keeps its last count). */
async function fetchUnreadCount(signal?: AbortSignal): Promise<number | null> {
  try {
    const data = await apiClient.get<NotificationPage>('/notifications', {
      query: { unread: true, limit: 1 },
      auth: 'probe',
      signal,
    });
    return data.unreadCount;
  } catch {
    return null; // the header must not break because of a background request
  }
}

export function NotificationBell({ className }: { className?: string }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState<number | null>(null);

  const load = useCallback((signal?: AbortSignal) => {
    void fetchUnreadCount(signal).then((count) => {
      if (count !== null && !signal?.aborted) setUnread(count);
    });
  }, []);

  // On first render and on every page change.
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, pathname]);

  // After "Mark as read" and when the user comes back to the tab.
  useEffect(() => {
    const reload = () => load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, reload);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, reload);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const badge = unread === null ? null : unreadBadge(unread);
  const label = unread === null ? 'Notifications' : unread === 0 ? 'Notifications, none unread' : `Notifications, ${unread} unread`;
  const active = pathname === '/notifications';

  return (
    <Link
      href="/notifications"
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'relative flex size-11 items-center justify-center rounded-md hover:bg-slate-100',
        active ? 'text-primary' : 'text-muted hover:text-foreground',
        className,
      )}
    >
      <BellIcon />
      {badge && (
        <span
          aria-hidden="true"
          className="absolute top-1 right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-none font-semibold text-white tabular-nums"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}

function BellIcon() {
  return (
    <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}
