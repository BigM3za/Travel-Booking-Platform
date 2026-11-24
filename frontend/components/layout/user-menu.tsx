'use client';
// Owner: Member 1. The account menu in the header (larger screens): who is logged in, their pages, Log out.
// Closes on Escape, on a click outside and when the page changes.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { cx } from '@/components/ui/cx';
import type { Account } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-provider';
import { ROLE_LABEL, accountNav, isActive } from '@/lib/navigation';

export function UserMenu({ user }: { user: Account }) {
  const { logout } = useAuth();
  const pathname = usePathname();
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const open = openOn === pathname;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpenOn(null);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenOn(null);
        button.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpenOn(open ? null : pathname)}
        className="flex min-h-10 max-w-56 items-center gap-2 rounded-md px-3 text-sm font-medium hover:bg-slate-100"
      >
        <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
          {initials(user.name)}
        </span>
        <span className="truncate">{user.name}</span>
        <svg className={cx('size-4 shrink-0 transition-transform', open && 'rotate-180')} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4z" />
        </svg>
      </button>

      {open && (
        <div id={menuId} className="absolute right-0 mt-2 w-64 rounded-lg border border-border bg-surface py-2 shadow-lg">
          <div className="border-b border-border px-4 pb-2">
            <p className="truncate text-sm font-medium">{user.name}</p>
            <p className="truncate text-xs text-subtle">{user.email}</p>
            <p className="mt-1 text-xs font-medium text-primary">{ROLE_LABEL[user.role]}</p>
          </div>
          <nav aria-label="Account">
            <ul className="py-1">
              {accountNav(user.role).map((item) => {
                const active = isActive(pathname, item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={cx('block px-4 py-2 text-sm', active ? 'bg-primary-soft text-primary' : 'hover:bg-slate-100')}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="border-t border-border pt-1">
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => {
                setLoggingOut(true);
                void logout().finally(() => setLoggingOut(false));
              }}
              className="block w-full px-4 py-2 text-left text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
            >
              {loggingOut ? 'Logging out…' : 'Log out'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}
