// Owner: Member 1. GEN-07. Query and response DTOs for Member 2's GET /api/admin/audit-logs.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';
import { Role } from '../../common/enums';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { AuditAction } from '../schemas/audit-log.schema';

export class AuditLogQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: AuditAction })
  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @ApiPropertyOptional({ description: 'User._id of the admin or moderator who acted.' })
  @IsOptional()
  @IsMongoId()
  actorId?: string;

  @ApiPropertyOptional({ example: 'USER', description: 'e.g. USER, AIRLINE, HOTEL, POST, COMMENT, REVIEW, ITINERARY, REPORT, FLIGHT' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  targetType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  targetId?: string;

  @ApiPropertyOptional({ example: '2026-11-01T00:00:00Z', description: 'Only entries at or after this instant.' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({ example: '2026-11-30T23:59:59Z', description: 'Only entries at or before this instant.' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;
}

export class AuditLogDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60701' })
  actorId: string;

  @ApiProperty({ enum: Role, example: Role.ADMIN })
  actorRole: Role;

  @ApiProperty({ enum: AuditAction, example: AuditAction.ACCOUNT_SUSPENDED })
  action: AuditAction;

  @ApiProperty({ example: 'USER' })
  targetType: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60722' })
  targetId: string;

  @ApiProperty({ example: { reason: 'Abusive posts' } })
  details: Record<string, unknown>;

  @ApiProperty({ example: '2026-11-05T09:30:00.000Z' })
  createdAt: Date;
}
