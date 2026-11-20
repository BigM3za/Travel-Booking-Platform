import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType, Role } from '../common/enums';

/** Use for private resources; admin booking access is a separate explicit endpoint. */
export function assertOwner(user: AuthUser, ownerId: { toString(): string }): void {
  if (user.id !== ownerId.toString())
    throw new NotFoundException({ code: 'RESOURCE_NOT_FOUND', message: 'Resource not found' });
}
export function assertModeratorAssignment(user: AuthUser, type: ProviderType, providerId: string): void {
  const role = type === ProviderType.AIRLINE ? Role.AIRLINE_MODERATOR : Role.HOTEL_MODERATOR;
  if (
    user.role !== role ||
    user.moderatorAssignment?.providerType !== type ||
    user.moderatorAssignment.providerId !== providerId
  ) {
    throw new ForbiddenException({ code: 'PROVIDER_NOT_ASSIGNED', message: 'This provider is not assigned to you' });
  }
}
