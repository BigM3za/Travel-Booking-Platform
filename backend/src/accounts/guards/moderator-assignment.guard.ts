import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ProviderType } from '../../common/enums';
import { assertModeratorAssignment } from '../access';
import { ASSIGNMENT_KEY } from '../decorators/access.decorators';
import type { AuthenticatedRequest } from './jwt-auth.guard';
@Injectable()
export class ModeratorAssignmentGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const assignment = this.reflector.getAllAndOverride<{ providerType: ProviderType; param: string }>(ASSIGNMENT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!assignment) return true;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!req.user) throw new UnauthorizedException();
    assertModeratorAssignment(req.user, assignment.providerType, String(req.params[assignment.param]));
    return true;
  }
}
