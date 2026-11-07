import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthUser } from '../../common/auth/auth-user';
import { ACCESS_TOKEN_COOKIE } from '../../common/constants';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { accountView, AuthService, passwordChangeRequired } from '../auth.service';
import { PASSWORD_CHANGE_ALLOWED_KEY, SKIP_AUTH_KEY } from '../decorators/access.decorators';
export interface AuthenticatedRequest extends Request {
  user: AuthUser;
  sessionId: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // SameSite cookies plus an Origin check on all browser mutations (including login).
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin) {
      const allowed = this.config.get<string[]>('CORS_ORIGINS') ?? [];
      const sameOrigin = `${req.protocol}://${req.get('host')}`;
      if (req.headers.origin !== sameOrigin && !allowed.includes(req.headers.origin))
        throw new ForbiddenException({ code: 'ORIGIN_NOT_ALLOWED', message: 'Request origin is not allowed' });
    }
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(SKIP_AUTH_KEY, targets)) return true;
    const access: unknown = req.cookies?.[ACCESS_TOKEN_COOKIE];
    if (!access && this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;
    const { user, sessionId } = await this.auth.authenticate(access);
    if (user.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(PASSWORD_CHANGE_ALLOWED_KEY, targets))
      passwordChangeRequired();
    const view = accountView(user);
    req.user = { id: view.id, email: view.email, role: view.role, moderatorAssignment: view.moderatorAssignment };
    req.sessionId = sessionId;
    return true;
  }
}
