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
