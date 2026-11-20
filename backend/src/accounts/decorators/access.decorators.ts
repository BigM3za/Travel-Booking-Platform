import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ProviderType, Role } from '../../common/enums';
import type { AuthenticatedRequest } from '../guards/jwt-auth.guard';

export const ROLES_KEY = 'accounts:roles';
export const SKIP_AUTH_KEY = 'accounts:skipAuth';
export const PASSWORD_CHANGE_ALLOWED_KEY = 'accounts:passwordChangeAllowed';
export const ASSIGNMENT_KEY = 'accounts:assignment';
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
/** Only auth endpoints that implement their own credential validation use this. */
export const SkipAuth = () => SetMetadata(SKIP_AUTH_KEY, true);
export const AllowPasswordChange = () => SetMetadata(PASSWORD_CHANGE_ALLOWED_KEY, true);
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthenticatedRequest>().user,
);
/** Param must identify the provider itself, not a flight/room/booking ID. */
export const AssignedProvider = (providerType: ProviderType, param = 'id') =>
  SetMetadata(ASSIGNMENT_KEY, { providerType, param });
