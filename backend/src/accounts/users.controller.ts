import { Body, Controller, Delete, Get, Patch, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { AccountsService } from './accounts.service';
import { AuthService } from './auth.service';
import { clearAuthCookies } from './auth.controller';
import { CurrentUser, Roles } from './decorators/access.decorators';
import { AccountDto, ConfirmationDto, MessageDto, UpdateProfileDto } from './dto/accounts.dto';
@ApiTags('Accounts')
@ApiCookieAuth('cookie')
@Roles(...Object.values(Role))
@ApiStandardErrors(400, 401, 403, 404)
@Controller('users')
export class UsersController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}
  @Get('me')
  @ApiOperation({ summary: 'ACC-09: View my profile' })
  @ApiOkResponse({ type: AccountDto })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
  @Patch('me')
  @ApiOperation({ summary: 'ACC-09: Update name, phone and display currency' })
  @ApiOkResponse({ type: AccountDto })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.accounts.updateProfile(user.id, dto);
  }
  @Delete('me')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ACC-12: Confirm and deactivate my account' })
  @ApiOkResponse({ type: MessageDto })
  @ApiStandardErrors(409)
  async deactivate(
    @CurrentUser() user: AuthUser,
    @Body() _dto: ConfirmationDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.accounts.deactivate(user.id);
    clearAuthCookies(res, this.config);
    return result;
  }
}
