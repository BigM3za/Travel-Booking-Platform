// Owner: Member 1. GEN-01. DTOs for GET /api/notifications and PATCH /api/notifications/:id/read.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsMongoId, IsOptional } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { PaginatedDto } from '../../common/dto/paginated.dto';
import { NotificationType } from '../schemas/notification.schema';

export class NotificationsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'true: only unread notifications.', example: true })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  unread?: boolean;
}

export class NotificationIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  @IsMongoId()
  id: string;
}

export class NotificationLinkDto {
  @ApiProperty({ example: 'FLIGHT_BOOKING' })
  resourceType: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60799' })
  resourceId: string;
}

export class NotificationDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60701' })
  userId: string;

  @ApiProperty({ enum: NotificationType, example: NotificationType.BOOKING_CONFIRMED })
  type: NotificationType;

  @ApiProperty({ example: 'Booking confirmed' })
  title: string;

  @ApiProperty({ example: 'Your flight SPX101 on 12 Nov is confirmed. Reference FB-7KQ2MX.' })
  message: string;

  @ApiPropertyOptional({ type: NotificationLinkDto })
  link?: NotificationLinkDto;

  @ApiProperty({ nullable: true, example: null, description: 'null while unread.' })
  readAt: Date | null;

  @ApiProperty({ example: '2026-11-05T09:30:00.000Z' })
  createdAt: Date;
}

/** GET /api/notifications: the list envelope plus the user's total unread count (GEN-01). */
export class NotificationListDto extends PaginatedDto<NotificationDto> {
  @ApiProperty({ type: [NotificationDto] })
  declare items: NotificationDto[];

  @ApiProperty({ example: 3, description: 'All unread notifications of the user, not just this page.' })
  unreadCount: number;
}
