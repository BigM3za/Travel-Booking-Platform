// Owner: Member 5. HTL-03, HTL-05, HTL-06: request and response DTOs for rooms.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateRoomDto {
  @ApiProperty({ example: '101', description: 'Room number or name, unique within the hotel.', maxLength: 50 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  name: string;

  @ApiProperty({ example: 'Double', maxLength: 50 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  type: string;

  @ApiProperty({ example: 1, minimum: 1, description: 'Number of beds, integer >= 1.' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beds: number;

  @ApiProperty({ example: 2, minimum: 1, description: 'Maximum occupancy, integer >= 1 (adults and children).' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxOccupancy: number;

  @ApiProperty({ example: 90, description: 'EGP per night, > 0, at most 2 decimals.' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  pricePerNight: number;
}

/** HTL-05: edit beds, occupancy and price (existing reservations keep their price). HTL-06: deactivate or reactivate. */
export class UpdateRoomDto {
  @ApiPropertyOptional({ example: 2, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  beds?: number;

  @ApiPropertyOptional({ example: 3, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxOccupancy?: number;

  @ApiPropertyOptional({ example: 110, description: 'EGP per night, > 0. Existing reservations keep their price.' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  pricePerNight?: number;

  @ApiPropertyOptional({
    example: false,
    description:
      "HTL-06: false deactivates the room (excluded from search, can't be booked). Refused with 409 while it has a Confirmed or Pending Payment reservation from today on. true reactivates it.",
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AvailabilityRangeDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60719', description: 'Range id.' })
  _id: string;

  @ApiProperty({ example: '2026-12-01', description: 'First bookable night (YYYY-MM-DD).' })
  startDate: string;

  @ApiProperty({ example: '2027-01-01', description: 'Day after the last bookable night (exclusive).' })
  endDate: string;
}

export class RoomDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60700' })
  hotelId: string;

  @ApiProperty({ example: '101' })
  name: string;

  @ApiProperty({ example: 'Double' })
  type: string;

  @ApiProperty({ example: 1 })
  beds: number;

  @ApiProperty({ example: 2 })
  maxOccupancy: number;

  @ApiProperty({ example: 90 })
  pricePerNight: number;

  @ApiProperty({ type: [AvailabilityRangeDto], description: 'Bookable ranges (HTL-04).' })
  availabilityRanges: AvailabilityRangeDto[];

  @ApiProperty({ example: true, description: 'false = deactivated (HTL-06): excluded from search.' })
  isActive: boolean;
}
