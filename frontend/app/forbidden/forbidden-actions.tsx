'use client';
// Owner: Member 1. Link back to the user's own home (ROLE_HOME).
import { ButtonLink } from '@/components/ui/button';
import { useAuth } from '@/lib/auth/auth-provider';
import { roleHome } from '@/lib/auth/routes';

export function ForbiddenActions() {
  const { user } = useAuth();
  return (
    <ButtonLink href={user ? roleHome(user.role) : '/'} className="mt-6">
      Go to your home page
    </ButtonLink>
  );
}
