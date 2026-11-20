// Owner: Member 1. GEN-01: the logged-in user's in-app notifications (any role).
// Member 2's global JwtAuthGuard authenticates the request (401 for guests, ACC-10) and @CurrentUser() reads it.
import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { NotificationDto, NotificationIdParamDto, NotificationListDto, NotificationsQueryDto } from './dto/notification.dto';
import { NotificationPage, NotificationsService } from './notifications.service';
import { Notification } from './schemas/notification.schema';

@ApiTags('Notifications')
@ApiCookieAuth(COOKIE_AUTH)
@Roles(...Object.values(Role))
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary: 'GEN-01: List my notifications and unread count',
    description: 'Newest first, paginated (GEN-05). Filter with unread=true. Sort: createdAt. Requires login (any role).',
  })
  @ApiOkResponse({ type: NotificationListDto })
  @ApiStandardErrors(400, 401)
  list(@CurrentUser() user: AuthUser, @Query() query: NotificationsQueryDto): Promise<NotificationPage> {
    return this.notifications.listForUser(user.id, query);
  }

  @Patch(':id/read')
  @ApiOperation({
    summary: 'GEN-01: Mark a notification as read',
    description: "Only the recipient can mark it; another user's notification is a 404. Marking twice is harmless.",
  })
  @ApiOkResponse({ type: NotificationDto })
  @ApiStandardErrors(400, 401, 404)
  markRead(@CurrentUser() user: AuthUser, @Param() params: NotificationIdParamDto): Promise<Notification> {
    return this.notifications.markRead(user.id, params.id);
  }
}
