import { Body, Controller, Get, HttpCode, Patch, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import type { AuthUser } from '../common/auth/auth-user';
import { ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE } from '../common/constants';
import { Public } from '../common/decorators/public.decorator';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { AuthService } from './auth.service';
import { AllowPasswordChange, CurrentUser, Roles, SkipAuth } from './decorators/access.decorators';
import { AccountDto, ChangePasswordDto, LoginDto, MessageDto, RegisterDto } from './dto/accounts.dto';
import { ACCESS_SECONDS } from './token.service';

export function cookieOptions(config: ConfigService): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: config.get('NODE_ENV') === 'production', path: '/' };
}
// Expire the Milestone 1 cookies so their more specific path cannot shadow a new session.
function clearLegacyCookies(res: Response, config: ConfigService) {
  const options = { ...cookieOptions(config), path: '/api' };
  res.clearCookie(ACCESS_TOKEN_COOKIE, options);
  res.clearCookie(REFRESH_TOKEN_COOKIE, options);
}
export function clearAuthCookies(res: Response, config: ConfigService) {
  clearLegacyCookies(res, config);
  res.clearCookie(ACCESS_TOKEN_COOKIE, cookieOptions(config));
  res.clearCookie(REFRESH_TOKEN_COOKIE, cookieOptions(config));
}
@ApiTags('Accounts')
@Controller('auth')
@ApiStandardErrors(400, 401, 403)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}
  private setCookies(res: Response, result: { access: string; refresh: string }) {
    res.cookie(ACCESS_TOKEN_COOKIE, result.access, { ...cookieOptions(this.config), maxAge: ACCESS_SECONDS * 1000 });
    // Browser session cookie: server-side idle expiry slides on authenticated requests.
    res.cookie(REFRESH_TOKEN_COOKIE, result.refresh, cookieOptions(this.config));
  }
  @Post('register')
  @Public()
  @SkipAuth()
  @ApiOperation({ summary: 'ACC-01: Register a traveller with terms/privacy consent' })
  @ApiCreatedResponse({ type: AccountDto })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @HttpCode(200)
  @Public()
  @SkipAuth()
  @ApiOperation({ summary: 'ACC-04: Log in (ACC-05 lockout, ACC-19 cookies)' })
  @ApiOkResponse({ type: AccountDto })
  @ApiStandardErrors(423)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, req.get('user-agent'));
    if (req.cookies?.[ACCESS_TOKEN_COOKIE] || req.cookies?.[REFRESH_TOKEN_COOKIE]) clearLegacyCookies(res, this.config);
    this.setCookies(res, result);
    return result.account;
  }
  @Post('refresh')
  @HttpCode(200)
  @SkipAuth()
  @ApiCookieAuth('cookie')
  @ApiOperation({ summary: 'ACC-06: Rotate the refresh cookie for an active session (ACC-19)' })
  @ApiOkResponse({ type: AccountDto })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.refresh(req.cookies?.[REFRESH_TOKEN_COOKIE]);
    clearLegacyCookies(res, this.config);
    this.setCookies(res, result);
    return result.account;
  }
  @Post('logout')
  @HttpCode(200)
  @SkipAuth()
  @ApiCookieAuth('cookie')
  @ApiOperation({ summary: 'ACC-06: Revoke the current session and clear cookies' })
  @ApiOkResponse({ type: MessageDto })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[ACCESS_TOKEN_COOKIE], req.cookies?.[REFRESH_TOKEN_COOKIE]);
    clearAuthCookies(res, this.config);
    return { message: 'Logged out' };
  }
  @Get('me')
  @AllowPasswordChange()
  @Roles(...Object.values(Role))
  @ApiCookieAuth('cookie')
  @ApiOperation({ summary: 'ACC-04: Get the current account (ACC-19)' })
  @ApiOkResponse({ type: AccountDto })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Patch('change-password')
  @AllowPasswordChange()
  @Roles(...Object.values(Role))
  @ApiCookieAuth('cookie')
  @ApiOperation({ summary: 'ACC-08: Change password and revoke all sessions' })
  @ApiOkResponse({ type: MessageDto })
  @ApiStandardErrors(409)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.changePassword(user.id, dto);
    clearAuthCookies(res, this.config);
    return result;
  }
}
