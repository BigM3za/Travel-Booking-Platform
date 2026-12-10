'use client';
// Owner: Member 1. The header on every page (GEN-14 to GEN-17): the site name, the role's navigation, the
// notifications bell (GEN-01), the account menu, and a menu button on phones.
//
// It is a client component fed by AuthProvider (GET /api/auth/me), so the root layout never reads cookies
// and every page keeps its own rendering strategy (Static, ISR or SSR). While the first check runs, the
// account area shows a placeholder, and staff areas show no links (instead of flashing the public ones).
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { buttonClasses } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Skeleton } from '@/components/ui/states';
import type { Account } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-provider';
import { loginUrl, roleHome } from '@/lib/auth/routes';
import { GUEST_ACTIONS, PUBLIC_NAV, ROLE_LABEL, accountNav, isActive, isStaffArea, mainNav, type NavItem } from '@/lib/navigation';
import { UserMenu } from './user-menu';

export const SITE_NAME = 'Travel Planning & Booking';

export function SiteHeader() {
  const { status, user, logout } = useAuth();
  const pathname = usePathname();
  // The phone menu is open for one page only: following a link closes it.
  const [menuOpenOn, setMenuOpenOn] = useState<string | null>(null);
  const menuOpen = menuOpenOn === pathname;

  const role = user?.role ?? null;
  const staff = role !== null && role !== 'USER';
  const links = status === 'loading' ? (isStaffArea(pathname) ? [] : PUBLIC_NAV) : mainNav(role);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-6 px-4">
        <Link href={user ? roleHome(user.role) : '/'} className="flex shrink-0 items-center gap-2 font-semibold">
          <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-md bg-primary text-white">
            ✈
          </span>
          <span className="hidden sm:inline">{SITE_NAME}</span>
          <span className="sm:hidden">Travel</span>
        </Link>

        {!staff && <NavLinks items={links} pathname={pathname} label="Main" className="hidden md:flex" />}

        <div className="ml-auto flex items-center gap-2">
          {/* GEN-01: every logged-in role gets notifications; the bell stays visible on phones too. */}
          {status === 'authenticated' && user && <NotificationBell />}
          <div className="hidden md:block">
            {status === 'loading' && <Skeleton className="h-9 w-28" />}
            {status === 'guest' && <GuestActions pathname={pathname} />}
            {status === 'authenticated' && user && <UserMenu user={user} />}
          </div>
          <button
            type="button"
            className="flex size-11 items-center justify-center rounded-md text-foreground hover:bg-slate-100 md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            onClick={() => setMenuOpenOn(menuOpen ? null : pathname)}
          >
            <MenuIcon open={menuOpen} />
          </button>
        </div>
      </div>

      {staff && links.length > 0 && (
        <div className="hidden border-t border-border md:block">
          <NavLinks items={links} pathname={pathname} label={`${ROLE_LABEL[role]} menu`} className="mx-auto max-w-6xl overflow-x-auto px-4" />
        </div>
      )}

      {menuOpen && (
        <MobileMenu
          id="mobile-menu"
          pathname={pathname}
          links={links}
          status={status}
          user={user}
          onLogout={logout}
        />
      )}
    </header>
  );
}

function NavLinks({ items, pathname, label, className }: { items: NavItem[]; pathname: string; label: string; className?: string }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={label} className={className}>
      <ul className="flex items-center gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'flex min-h-10 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap',
                  active ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-slate-100 hover:text-foreground',
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function GuestActions({ pathname }: { pathname: string }) {
  const [login, register] = GUEST_ACTIONS;
  return (
    <div className="flex items-center gap-2">
      {/* After logging in, come back to this page (ACC-10). */}
      <Link href={loginUrl(pathname)} className={buttonClasses({ variant: 'ghost', size: 'sm' })}>
        {login.label}
      </Link>
      <Link href={register.href} className={buttonClasses({ size: 'sm' })}>
        {register.label}
      </Link>
    </div>
  );
}

function MobileMenu({
  id,
  pathname,
  links,
  status,
  user,
  onLogout,
}: {
  id: string;
  pathname: string;
  links: NavItem[];
  status: 'loading' | 'authenticated' | 'guest';
  user: Account | null;
  onLogout: () => Promise<void>;
}) {
  const [loggingOut, setLoggingOut] = useState(false);
  const linkClass = (active: boolean) =>
    cx('flex min-h-11 items-center rounded-md px-3 text-base font-medium', active ? 'bg-primary-soft text-primary' : 'hover:bg-slate-100');

  return (
    <div id={id} className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border bg-surface px-4 pt-2 pb-4 md:hidden">
      {links.length > 0 && (
        <nav aria-label="Main">
          <ul>
            {links.map((item) => (
              <li key={item.href}>
                <Link href={item.href} aria-current={isActive(pathname, item) ? 'page' : undefined} className={linkClass(isActive(pathname, item))}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {status === 'authenticated' && user && (
        <div className="mt-2 border-t border-border pt-2">
          <p className="px-3 py-2 text-sm">
            <span className="block font-medium">{user.name}</span>
            <span className="text-subtle">{ROLE_LABEL[user.role]}</span>
          </p>
          <nav aria-label="Account">
            <ul>
              {accountNav(user.role).map((item) => (
                <li key={item.href}>
                  <Link href={item.href} aria-current={isActive(pathname, item) ? 'page' : undefined} className={linkClass(isActive(pathname, item))}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <button
            type="button"
            disabled={loggingOut}
            onClick={() => {
              setLoggingOut(true);
              void onLogout().finally(() => setLoggingOut(false));
            }}
            className="mt-1 flex min-h-11 w-full items-center rounded-md px-3 text-left text-base font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
          >
            {loggingOut ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      )}

      {status === 'guest' && (
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3">
          <Link href={loginUrl(pathname)} className={buttonClasses({ variant: 'secondary' })}>
            {GUEST_ACTIONS[0].label}
          </Link>
          <Link href={GUEST_ACTIONS[1].href} className={buttonClasses()}>
            {GUEST_ACTIONS[1].label}
          </Link>
        </div>
      )}
    </div>
  );
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg className="size-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
    </svg>
  );
}
