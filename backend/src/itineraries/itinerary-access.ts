// Owner: Member 7. Who may do what with an itinerary (ITN-01, ITN-03, ITN-20, ITN-21, GEN-10, A-56).
//
// The logged-in user is read from request.user, which Member 2's JwtAuthGuard fills in (A-53).
// @Roles(Role.USER) on private route handlers rejects other roles before validation; these helpers
// only retrieve the authenticated user for owner-scoped service calls.
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { AuthUser, REQUEST_USER_KEY } from '../common/auth/auth-user';

/** The logged-in user, or undefined for a guest (public endpoints). */
export function optionalUser(request: Request): AuthUser | undefined {
  const user = (request as unknown as Record<string, unknown>)[REQUEST_USER_KEY] as AuthUser | undefined;
  return user?.id ? user : undefined;
}

/** 401 for guests (ACC-10). */
export function requireUser(request: Request): AuthUser {
  const user = optionalUser(request);
  if (!user) throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Log in first' });
  return user;
}

/** The same 404 for "doesn't exist" and "not yours", so other users' itineraries stay invisible (ACC-11). */
export function itineraryNotFound(): NotFoundException {
  return new NotFoundException({ code: 'ITINERARY_NOT_FOUND', message: 'Itinerary not found' });
}
