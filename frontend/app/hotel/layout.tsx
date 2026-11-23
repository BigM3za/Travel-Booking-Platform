// Owner: Member 1. Hotel moderator area (Members 5, 6): only HOTEL_MODERATOR may open /hotel and every page below it.
// Guests go to /login?returnTo=... (proxy.ts and requireUser), other roles to /forbidden. Members add their
// pages inside this folder; the backend still checks the role (and the moderator's ONE provider) on every call.
import { requireRole } from '@/lib/auth/current-user';

export default async function Layout({ children }: LayoutProps<'/hotel'>) {
  await requireRole('HOTEL_MODERATOR');
  return children;
}
