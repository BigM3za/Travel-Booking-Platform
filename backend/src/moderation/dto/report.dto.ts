// Owner: Member 8. Request and response shapes for reports (GEN-09) and admin moderation (GEN-10).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { ContentType, ReportStatus } from '../../common/enums';

export const REPORT_REASON_MAX = 500;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

export enum ReportAction {
  DISMISS = 'DISMISS',
  HIDE = 'HIDE',
  DELETE = 'DELETE',
}

// ---------- Requests ----------

export class CreateReportDto {
  @ApiProperty({ enum: ContentType, example: ContentType.POST })
  @Transform(upper)
  @IsEnum(ContentType)
  targetType: ContentType;

  @ApiProperty({
    example: '6720f1c2a1b2c3d4e5f60123',
    description: 'The id of the post, comment, review or itinerary.',
  })
  @IsMongoId()
  targetId: string;

  @ApiProperty({ example: 'Spam: this post only advertises a shop.', maxLength: REPORT_REASON_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(REPORT_REASON_MAX)
  reason: string;
}

export class ReportsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ReportStatus, default: ReportStatus.OPEN, description: 'Default OPEN (the queue).' })
  @IsOptional()
  @Transform(upper)
  @IsEnum(ReportStatus)
  status?: ReportStatus;

  @ApiPropertyOptional({ enum: ContentType })
  @IsOptional()
  @Transform(upper)
  @IsEnum(ContentType)
  targetType?: ContentType;

  @ApiPropertyOptional({ description: 'Sort: createdAt (default "-createdAt") or resolvedAt.', example: '-createdAt' })
  declare sort?: string;
}

export class ResolveReportDto {
  @ApiProperty({
    enum: ReportAction,
    example: ReportAction.HIDE,
    description:
      'DISMISS closes the report only; HIDE and DELETE act on the content and close every open report about it.',
  })
  @Transform(upper)
  @IsEnum(ReportAction)
  action: ReportAction;

  @ApiPropertyOptional({ example: 'Advertising, against the community rules.', maxLength: REPORT_REASON_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(REPORT_REASON_MAX)
  note?: string;
}

export class ContentParamsDto {
  @ApiProperty({ enum: ['post', 'comment', 'review', 'itinerary'], example: 'post', description: 'Case-insensitive.' })
  @Transform(upper)
  @IsIn(Object.values(ContentType))
  type: ContentType;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  @IsMongoId()
  id: string;
}

export class SetHiddenDto {
  @ApiProperty({ example: true, description: 'true hides the content, false makes it visible again.' })
  @IsBoolean()
  hidden: boolean;
}

// ---------- Responses ----------

export class ReporterDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60789', nullable: true })
  id: string | null;

  @ApiProperty({ example: 'Sara Ali' })
  name: string;
}

export class ReportDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60abc' })
  _id: string;

  @ApiProperty({ enum: ContentType, example: ContentType.POST })
  targetType: ContentType;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  targetId: string;

  @ApiProperty({ example: 'Spam: this post only advertises a shop.' })
  reason: string;

  @ApiProperty({ enum: ReportStatus, example: ReportStatus.OPEN })
  status: ReportStatus;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  createdAt: Date;

  @ApiPropertyOptional({ example: '2026-11-12T12:00:00.000Z' })
  resolvedAt?: Date;

  @ApiPropertyOptional({ example: '6720f1c2a1b2c3d4e5f60001' })
  resolvedBy?: string;

  @ApiPropertyOptional({ example: 'Advertising, against the community rules.' })
  resolutionNote?: string;
}

export class AdminReportDto extends ReportDto {
  @ApiProperty({ type: ReporterDto })
  reporter: ReporterDto;

  @ApiProperty({
    example: 'Best souvenir shop in Cairo',
    nullable: true,
    description: 'A short preview of the reported content (null if it no longer exists).',
  })
  contentPreview: string | null;
}

export class ModerationResultDto {
  @ApiProperty({ enum: ContentType, example: ContentType.POST })
  targetType: ContentType;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  targetId: string;

  @ApiProperty({
    example: 'CONTENT_HIDDEN',
    enum: ['REPORT_DISMISSED', 'CONTENT_HIDDEN', 'CONTENT_UNHIDDEN', 'CONTENT_DELETED'],
  })
  action: string;

  @ApiProperty({
    example: true,
    description:
      'Whether the content itself changed. false when it was already in that state (nothing new is audit-logged); ' +
      'always false for DISMISS, which only closes the report.',
  })
  changed: boolean;

  @ApiProperty({ example: 2, description: 'How many open reports about this content were closed.' })
  reportsClosed: number;
}
