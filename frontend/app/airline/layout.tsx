// Owner: Member 1. Airline moderator area (Members 3, 4): only AIRLINE_MODERATOR may open /airline and every page below it.
// Guests go to /login?returnTo=... (proxy.ts and requireUser), other roles to /forbidden. Members add their
// pages inside this folder; the backend still checks the role (and the moderator's ONE provider) on every call.
import { requireRole } from '@/lib/auth/current-user';

export default async function Layout({ children }: LayoutProps<'/airline'>) {
  await requireRole('AIRLINE_MODERATOR');
  return children;
}
