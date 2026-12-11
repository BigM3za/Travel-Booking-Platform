// Owner: Member 1. Admin area (Members 2, 3, 5, 8): only ADMIN may open /admin and every page below it.
// Guests go to /login?returnTo=... (proxy.ts and requireUser), other roles to /forbidden. Members add their
// pages inside this folder; the backend still checks the role (and the moderator's ONE provider) on every call.
import { requireRole } from '@/lib/auth/current-user';

export default async function Layout({ children }: LayoutProps<'/admin'>) {
  await requireRole('ADMIN');
  return children;
}
