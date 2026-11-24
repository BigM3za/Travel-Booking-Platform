// Owner: Member 1. Tabs that are links (GEN-14): each tab is its own URL, so server-rendered lists can be
// filtered by the query string and shared. Server-compatible.
//
//   <TabLinks label="Bookings" items={[
//     { href: '/bookings/flights?status=upcoming', label: 'Upcoming', active: status === 'upcoming' },
//     { href: '/bookings/flights?status=past', label: 'Past', active: status === 'past' },
//   ]} />
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cx } from './cx';

export interface TabLinkItem {
  href: string;
  label: ReactNode;
  active: boolean;
}

export function TabLinks({ items, label, className }: { items: TabLinkItem[]; label: string; className?: string }) {
  return (
    <nav aria-label={label} className={cx('overflow-x-auto border-b border-border', className)}>
      <ul className="flex gap-1">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.active ? 'page' : undefined}
              className={cx(
                '-mb-px flex min-h-11 items-center border-b-2 px-4 text-sm font-medium whitespace-nowrap',
                item.active ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-foreground',
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
