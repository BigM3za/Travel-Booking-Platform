// Owner: Member 1. GEN-01: the logged-in user's in-app notifications (any role).
// Requires login: request.user comes from Member 2's JwtAuthGuard (A-53).
import { Controller, Get, Param, Patch, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { COOKIE_AUTH } from '../app.setup';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { NotificationDto, NotificationIdParamDto, NotificationListDto, NotificationsQueryDto } from './dto/notification.dto';
import { NotificationPage, NotificationsService } from './notifications.service';
import { requireAuthUser } from './require-auth-user';
import { Notification } from './schemas/notification.schema';

@ApiTags('Notifications')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'GEN-01: List my notifications and unread count',
    description: 'Newest first, paginated (GEN-05). Filter with unread=true. Sort: createdAt. Requires login.',
  })
  @ApiOkResponse({ type: NotificationListDto })
  @ApiStandardErrors(400, 401)
  list(@Req() request: Request, @Query() query: NotificationsQueryDto): Promise<NotificationPage> {
    return this.notifications.listForUser(requireAuthUser(request).id, query);
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'GEN-01: Mark a notification as read',
    description: "Only the recipient can mark it; another user's notification is a 404. Marking twice is harmless.",
  })
  @ApiOkResponse({ type: NotificationDto })
  @ApiStandardErrors(400, 401, 404)
  markRead(@Req() request: Request, @Param() params: NotificationIdParamDto): Promise<Notification> {
    return this.notifications.markRead(requireAuthUser(request).id, params.id);
  }
}
