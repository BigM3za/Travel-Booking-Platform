// Owner: Member 5. HTL-04, HTL-05, HTL-06, HTL-08: availability ranges, blocks and the room status view.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsMongoId, IsOptional, Matches, ValidateIf } from 'class-validator';

export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = (field: string) => `${field} must be a date in YYYY-MM-DD format`;

/** HTL-04: one bookable range, half-open: startDate is the first night, endDate is the day after the last night. */
export class AddAvailabilityRangeDto {
  @ApiProperty({ example: '2026-12-01', description: 'First bookable night (YYYY-MM-DD).' })
  @Matches(DATE_ONLY, { message: DATE_MESSAGE('startDate') })
  startDate: string;

  @ApiProperty({
    example: '2027-01-01',
    description: 'Day after the last bookable night (exclusive), like a check-out date. Must be after startDate.',
  })
  @Matches(DATE_ONLY, { message: DATE_MESSAGE('endDate') })
  endDate: string;
}

export enum AvailabilityAction {
  /** HTL-05: change the dates of one range. */
  UPDATE_RANGE = 'UPDATE_RANGE',
  /** HTL-05: delete one range. */
  REMOVE_RANGE = 'REMOVE_RANGE',
  /** HTL-06: block a date range. */
  BLOCK = 'BLOCK',
  /** HTL-06: lift a block. */
  UNBLOCK = 'UNBLOCK',
}

/** HTL-05, HTL-06: one change to a room's availability. Which fields are required depends on `action`. */
export class UpdateAvailabilityDto {
  @ApiProperty({
    enum: AvailabilityAction,
    example: AvailabilityAction.BLOCK,
    description:
      'UPDATE_RANGE: rangeId + startDate + endDate. REMOVE_RANGE: rangeId. BLOCK: startDate + endDate. UNBLOCK: blockId.',
  })
  @IsEnum(AvailabilityAction)
  action: AvailabilityAction;

  @ApiPropertyOptional({ example: '6720f1c2a1b2c3d4e5f60719', description: 'For UPDATE_RANGE and REMOVE_RANGE.' })
  @ValidateIf((o: UpdateAvailabilityDto) =>
    [AvailabilityAction.UPDATE_RANGE, AvailabilityAction.REMOVE_RANGE].includes(o.action),
  )
  @IsMongoId()
  rangeId?: string;

  @ApiPropertyOptional({ example: '2026-12-24', description: 'For UPDATE_RANGE and BLOCK. First night (YYYY-MM-DD).' })
  @ValidateIf((o: UpdateAvailabilityDto) =>
    [AvailabilityAction.UPDATE_RANGE, AvailabilityAction.BLOCK].includes(o.action),
  )
  @Matches(DATE_ONLY, { message: DATE_MESSAGE('startDate') })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-12-27',
    description: 'For UPDATE_RANGE and BLOCK. Day after the last night (exclusive).',
  })
  @ValidateIf((o: UpdateAvailabilityDto) =>
    [AvailabilityAction.UPDATE_RANGE, AvailabilityAction.BLOCK].includes(o.action),
  )
  @Matches(DATE_ONLY, { message: DATE_MESSAGE('endDate') })
  endDate?: string;

  @ApiPropertyOptional({
    example: '6720f1c2a1b2c3d4e5f60720',
    description: 'For UNBLOCK: the blockId returned by BLOCK.',
  })
  @ValidateIf((o: UpdateAvailabilityDto) => o.action === AvailabilityAction.UNBLOCK)
  @IsMongoId()
  blockId?: string;
}

export class RoomStatusQueryDto {
  @ApiProperty({ example: '2026-12-01', description: 'First night to show (YYYY-MM-DD).' })
  @Matches(DATE_ONLY, { message: DATE_MESSAGE('from') })
  from: string;

  @ApiProperty({
    example: '2026-12-15',
    description: 'Day after the last night to show (exclusive). At most 62 nights.',
  })
  @Matches(DATE_ONLY, { message: DATE_MESSAGE('to') })
  to: string;

  @ApiPropertyOptional({ example: '6720f1c2a1b2c3d4e5f60718', description: 'Only this room.' })
  @IsOptional()
  @IsMongoId()
  roomId?: string;
}

export enum NightStatus {
  AVAILABLE = 'AVAILABLE',
  BOOKED = 'BOOKED',
  BLOCKED = 'BLOCKED',
}

export enum BlockedReason {
  /** A moderator block (HTL-06). */
  BLOCKED_RANGE = 'BLOCKED_RANGE',
  /** Outside every availability range (A-48). */
  NOT_OPEN = 'NOT_OPEN',
}

export class NightStatusDto {
  @ApiProperty({ example: '2026-12-24' })
  date: string;

  @ApiProperty({ enum: NightStatus })
  status: NightStatus;

  @ApiPropertyOptional({
    example: 'HB-7K2M9Q',
    description: 'BOOKED: the reservation reference (Confirmed or Completed).',
  })
  reference?: string;

  @ApiPropertyOptional({ example: '6720f1c2a1b2c3d4e5f60730', description: 'BOOKED: the reservation id.' })
  bookingId?: string;

  @ApiPropertyOptional({ example: 'PENDING_PAYMENT', description: 'BOOKED: the reservation status.' })
  bookingStatus?: string;

  @ApiPropertyOptional({ enum: BlockedReason, description: 'BLOCKED: why.' })
  reason?: BlockedReason;

  @ApiPropertyOptional({ example: '6720f1c2a1b2c3d4e5f60720', description: 'BLOCKED_RANGE: the block, for UNBLOCK.' })
  blockId?: string;
}

export class RoomStatusDto {
  @ApiProperty() roomId: string;
  @ApiProperty({ example: '101' }) name: string;
  @ApiProperty({ example: 'Double' }) type: string;
  @ApiProperty({ example: true }) isActive: boolean;
  @ApiProperty({ type: [NightStatusDto] }) nights: NightStatusDto[];
}

export class HotelStatusViewDto {
  @ApiProperty({ example: '2026-12-01' }) from: string;
  @ApiProperty({ example: '2026-12-15' }) to: string;
  @ApiProperty({ type: [RoomStatusDto] }) rooms: RoomStatusDto[];
}

export class BlockResultDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60720', description: 'Use with action UNBLOCK.' })
  blockId: string;

  @ApiProperty({ example: '2026-12-24' }) startDate: string;
  @ApiProperty({ example: '2026-12-27' }) endDate: string;
  @ApiProperty({ example: 3 }) nights: number;
}
