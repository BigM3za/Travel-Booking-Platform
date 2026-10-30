// Owner: Member 1. A-53. Reads the logged-in user that Member 2's JwtAuthGuard puts on request.user.
// Until that guard is registered there is never a user, so these endpoints answer 401 for everyone.
// Once Member 2 merges @CurrentUser(), this helper can be replaced by it.
import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthUser, REQUEST_USER_KEY } from '../common/auth/auth-user';

export function requireAuthUser(request: Request): AuthUser {
  const user = (request as unknown as Record<string, unknown>)[REQUEST_USER_KEY] as AuthUser | undefined;
  if (!user?.id) {
    throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Log in first' });
  }
  return user;
}
