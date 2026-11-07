import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditLogDto, AuditLogQueryDto } from '../audit/dto/audit-log.dto';
import type { AuthUser } from '../common/auth/auth-user';
import { AccountStatus, Role } from '../common/enums';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import { ProviderAdminService } from './provider-admin.service';
import { AccountsService } from './accounts.service';
import { BookingsAdminService } from './bookings-admin.service';
import { CurrentUser, Roles } from './decorators/access.decorators';
import {
  AccountDto,
  AccountListItemDto,
  AccountsQueryDto,
  BookingSummaryDto,
  BookingsQueryDto,
  CreateModeratorDto,
  IdParamDto,
  MessageDto,
  TemporaryPasswordDto,
  ProviderParamDto,
  ProviderStatusDto,
} from './dto/accounts.dto';
@ApiTags('Administration')
@ApiCookieAuth('cookie')
@Roles(Role.ADMIN)
@ApiStandardErrors(400, 401, 403, 404, 409)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly providers: ProviderAdminService,
    private readonly accounts: AccountsService,
    private readonly bookings: BookingsAdminService,
    private readonly audit: AuditLogService,
  ) {}
  @Post('moderators')
  @ApiOperation({ summary: 'ACC-13: Create a moderator for exactly one provider' })
  @ApiCreatedResponse({ type: AccountDto })
  createModerator(@CurrentUser() actor: AuthUser, @Body() dto: CreateModeratorDto) {
    return this.accounts.createModerator(actor, dto);
  }
  @Get('accounts')
  @ApiOperation({ summary: 'ACC-14: Search and filter accounts' })
  @ApiPaginatedResponse(AccountListItemDto)
  accountsList(@Query() query: AccountsQueryDto) {
    return this.accounts.list(query);
  }
  @Patch('accounts/:id/suspend')
  @ApiOperation({ summary: 'ACC-15: Suspend a moderator or user (ACC-16)' })
  @ApiOkResponse({ type: AccountDto })
  suspend(@CurrentUser() actor: AuthUser, @Param() { id }: IdParamDto) {
    return this.accounts.changeStatus(actor, id, AccountStatus.SUSPENDED);
  }
  @Patch('accounts/:id/reactivate')
  @ApiOperation({ summary: 'ACC-15: Reactivate a moderator or user (ACC-16)' })
  @ApiOkResponse({ type: AccountDto })
  reactivate(@CurrentUser() actor: AuthUser, @Param() { id }: IdParamDto) {
    return this.accounts.changeStatus(actor, id, AccountStatus.ACTIVE);
  }
  @Post('users/:id/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'ACC-07a: Set a temporary password for a user or moderator' })
  @ApiOkResponse({ type: MessageDto })
  resetPassword(@CurrentUser() actor: AuthUser, @Param() { id }: IdParamDto, @Body() dto: TemporaryPasswordDto) {
    return this.accounts.resetPassword(actor, id, dto.temporaryPassword);
  }
  @Patch('providers/:type/:id/deactivate')
  @ApiOperation({ summary: 'ACC-15: Deactivate an airline or hotel and notify its moderators' })
  @ApiOkResponse({ type: ProviderStatusDto })
  deactivateProvider(@CurrentUser() actor: AuthUser, @Param() params: ProviderParamDto) {
    return this.providers.setActive(actor, params.type, params.id, false);
  }
  @Patch('providers/:type/:id/reactivate')
  @ApiOperation({ summary: 'ACC-15: Reactivate an airline or hotel and notify its moderators' })
  @ApiOkResponse({ type: ProviderStatusDto })
  reactivateProvider(@CurrentUser() actor: AuthUser, @Param() params: ProviderParamDto) {
    return this.providers.setActive(actor, params.type, params.id, true);
  }
  @Get('bookings')
  @ApiOperation({ summary: 'ACC-17: List all flight and hotel bookings' })
  @ApiPaginatedResponse(BookingSummaryDto)
  bookingsList(@Query() query: BookingsQueryDto) {
    return this.bookings.list(query);
  }
  @Get('audit-logs')
  @ApiOperation({ summary: 'GEN-07: List administrative audit records' })
  @ApiPaginatedResponse(AuditLogDto)
  auditList(@Query() query: AuditLogQueryDto) {
    return this.audit.list(query);
  }
}
