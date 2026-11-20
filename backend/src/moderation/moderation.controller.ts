// Owner: Member 8. GEN-09 (POST /api/reports) and GEN-10 (admin moderation), audit-logged (GEN-07).
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiErrorDto } from '../common/swagger/api-error.dto';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  AdminReportDto,
  ContentParamsDto,
  CreateReportDto,
  ModerationResultDto,
  ReportDto,
  ReportsQueryDto,
  ResolveReportDto,
  SetHiddenDto,
} from './dto/report.dto';
import { ReportsService } from './reports.service';

const NOT_AVAILABLE = ApiResponse({
  status: 501,
  type: ApiErrorDto,
  description: 'CONTENT_TYPE_NOT_AVAILABLE: that content type has not registered its moderation handler yet',
});

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @Roles(Role.USER)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'GEN-09: Report a post, comment, review or itinerary',
    description:
      'A reason is required (1 to 500 characters). At most one report per user per item: a second one is 409 ALREADY_REPORTED. ' +
      'You can only report content you can see, and not your own.',
  })
  @ApiCreatedResponse({ type: ReportDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  @NOT_AVAILABLE
  create(@Body() dto: CreateReportDto, @CurrentUser() user: AuthUser) {
    return this.reports.create(user, dto);
  }
}

@ApiTags('Admin: Moderation')
@Controller('admin')
@Roles(Role.ADMIN)
@ApiCookieAuth(COOKIE_AUTH)
export class AdminModerationController {
  constructor(private readonly reports: ReportsService) {}

  @Get('reports')
  @ApiOperation({
    summary: 'GEN-10: List reports (open by default)',
    description: 'Newest first, with the reporter and a preview of the content. Filter by status and targetType.',
  })
  @ApiPaginatedResponse(AdminReportDto)
  @ApiStandardErrors(400, 401, 403)
  list(@Query() query: ReportsQueryDto) {
    return this.reports.list(query);
  }

  @Patch('reports/:id')
  @ApiOperation({
    summary: 'GEN-10: Resolve a report (dismiss, hide or delete)',
    description:
      'DISMISS closes this report. HIDE or DELETE act on the reported content and close every open report about it. Audit-logged.',
  })
  @ApiOkResponse({ type: ModerationResultDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  @NOT_AVAILABLE
  resolve(@Param('id') id: string, @Body() dto: ResolveReportDto, @CurrentUser() admin: AuthUser) {
    return this.reports.resolve(id, admin, dto);
  }

  @Patch('content/:type/:id/hide')
  @ApiOperation({
    summary: 'GEN-10: Hide or unhide any post, comment, review or itinerary',
    description:
      'type is post, comment, review or itinerary. Hidden content is visible only to its author and admins. ' +
      'Hiding closes the open reports about it. Audit-logged (CONTENT_HIDDEN / CONTENT_UNHIDDEN).',
  })
  @ApiOkResponse({ type: ModerationResultDto })
  @ApiStandardErrors(400, 401, 403, 404)
  @NOT_AVAILABLE
  hide(@Param() { type, id }: ContentParamsDto, @Body() dto: SetHiddenDto, @CurrentUser() admin: AuthUser) {
    return this.reports.setHidden(type, id, dto.hidden, admin);
  }

  @Delete('content/:type/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'GEN-10: Delete any post, comment, review or itinerary',
    description:
      'type is post, comment, review or itinerary. Closes the open reports about it. Audit-logged (CONTENT_DELETED).',
  })
  @ApiOkResponse({ type: ModerationResultDto })
  @ApiStandardErrors(400, 401, 403, 404)
  @NOT_AVAILABLE
  remove(@Param() { type, id }: ContentParamsDto, @CurrentUser() admin: AuthUser) {
    return this.reports.deleteContent(type, id, admin);
  }
}
