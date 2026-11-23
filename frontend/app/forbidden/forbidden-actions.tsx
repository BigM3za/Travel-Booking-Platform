'use client';
// Owner: Member 1. Link back to the user's own home (ROLE_HOME).
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-provider';
import { roleHome } from '@/lib/auth/routes';

export function ForbiddenActions() {
  const { user } = useAuth();
  return (
    <Link href={user ? roleHome(user.role) : '/'} className="mt-6 inline-block font-medium text-blue-700 underline">
      Go to your home page
    </Link>
  );
}
