// Owner: Member 1. GEN-14: the navigation of each role. It links only to routes in the Milestone 2 work
// plan (docs/team-work-plan-m2.pdf). Pure data and functions, shared by the header and the unit tests.
// A link here is a convenience: each page and the backend still check the role (GEN-13).
import type { Role } from './api/types';

export interface NavItem {
  href: string;
  label: string;
  /** Active only on this exact path (a section's home, e.g. "/admin"), not on the pages below it. */
  exact?: boolean;
}

export const ROLE_LABEL: Record<Role, string> = {
  USER: 'Traveller',
  ADMIN: 'Administrator',
  AIRLINE_MODERATOR: 'Airline moderator',
  HOTEL_MODERATOR: 'Hotel moderator',
};

/** Public pages: guests and travellers (Members 3, 5, 7, 8). */
export const PUBLIC_NAV: NavItem[] = [
  { href: '/flights', label: 'Flights' },
  { href: '/hotels', label: 'Hotels' },
  { href: '/explore', label: 'Explore itineraries' },
  { href: '/blog', label: 'Blog' },
];

/** Admin screens (Members 2, 3, 5, 8). */
const ADMIN_NAV: NavItem[] = [
  { href: '/admin', label: 'Dashboard', exact: true },
  { href: '/admin/accounts', label: 'Accounts' },
  { href: '/admin/moderators/new', label: 'New moderator' },
  { href: '/admin/providers', label: 'Providers' },
  { href: '/admin/airlines', label: 'Airlines' },
  { href: '/admin/hotels', label: 'Hotels' },
  { href: '/admin/bookings', label: 'Bookings' },
  { href: '/admin/reports', label: 'Reports' },
  { href: '/admin/audit-logs', label: 'Audit log' },
];

/** The airline moderator's screens (Members 3, 4). */
const AIRLINE_NAV: NavItem[] = [
  { href: '/airline', label: 'Dashboard', exact: true },
  { href: '/airline/flights', label: 'Flights' },
  { href: '/airline/profile', label: 'Airline profile' },
  { href: '/airline/policies', label: 'Policies' },
];

/** The hotel moderator's screens (Members 5, 6). */
const HOTEL_NAV: NavItem[] = [
  { href: '/hotel', label: 'Dashboard', exact: true },
  { href: '/hotel/rooms', label: 'Rooms' },
  { href: '/hotel/availability', label: 'Availability' },
  { href: '/hotel/reservations', label: 'Reservations' },
  { href: '/hotel/profile', label: 'Hotel profile' },
  { href: '/hotel/policies', label: 'Policies' },
];

const MAIN_NAV: Record<Role, NavItem[]> = {
  USER: PUBLIC_NAV,
  ADMIN: ADMIN_NAV,
  AIRLINE_MODERATOR: AIRLINE_NAV,
  HOTEL_MODERATOR: HOTEL_NAV,
};

/**
 * The main links for a role; null is a guest. Guests and travellers get the public pages (in the header row);
 * staff get their own area's screens (in a second header row).
 */
export function mainNav(role: Role | null): NavItem[] {
  return role ? MAIN_NAV[role] : PUBLIC_NAV;
}

/**
 * The account menu: a traveller's own pages (Members 4, 6, 7, 8) and everyone's profile pages (Member 2).
 */
export function accountNav(role: Role): NavItem[] {
  const own: NavItem[] = [
    { href: '/account', label: 'My profile', exact: true },
    { href: '/account/password', label: 'Change password' },
  ];
  if (role !== 'USER') return own;
  return [
    { href: '/itineraries', label: 'My itineraries' },
    { href: '/bookings/flights', label: 'Flight bookings' },
    { href: '/bookings/hotels', label: 'Hotel bookings' },
    { href: '/blog/mine', label: 'My posts' },
    { href: '/blog/new', label: 'Write a post' },
    ...own,
  ];
}

/** Guest links on the right of the header (Member 2). */
export const GUEST_ACTIONS: NavItem[] = [
  { href: '/login', label: 'Log in' },
  { href: '/register', label: 'Register' },
];

/** True when the link is the current page or (unless `exact`) a page below it. */
export function isActive(pathname: string, item: NavItem): boolean {
  if (item.exact || item.href === '/') return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** True on the staff areas (/admin, /airline, /hotel; not /hotels). */
export function isStaffArea(pathname: string): boolean {
  const first = pathname.split('/').filter(Boolean)[0];
  return first === 'admin' || first === 'airline' || first === 'hotel';
}
