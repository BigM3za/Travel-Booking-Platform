// Owner: Member 5. HTL-01, HTL-02, HTL-09, HTL-10: request and response DTOs for the hotel profile and policies.
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
/** Query strings arrive as text: "true" / "false" become booleans, anything else is left for @IsBoolean to reject. */
const queryBoolean = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);
const trimEach = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value;

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export class CreateHotelDto {
  @ApiProperty({ example: 'Nile Garden Hotel', maxLength: 150 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({ example: '12 River Walk, Garden District, Cairo', maxLength: 300 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @ApiProperty({ example: 'cairo', description: 'City id from GET /api/cities. Must belong to countryCode.' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  cityId: string;

  @ApiProperty({ example: 'EG', description: 'Country code from GET /api/countries.' })
  @Transform(trimUpper)
  @IsString()
  @IsNotEmpty()
  countryCode: string;

  @ApiPropertyOptional({ example: 'A quiet riverside hotel with a rooftop terrace.', maxLength: 5000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiProperty({ example: 4, minimum: 1, maximum: 5, description: 'Star class, integer 1-5.' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  starClass: number;

  @ApiPropertyOptional({ example: ['Free Wi-Fi', 'Pool', 'Breakfast'], type: [String] })
  @IsOptional()
  @Transform(trimEach)
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(60, { each: true })
  amenities?: string[];
}

/** HTL-01: the assigned moderator edits any subset of the profile fields. */
export class UpdateHotelDto extends PartialType(CreateHotelDto) {}

export class HotelCancellationTierDto {
  @ApiProperty({ example: 7, description: 'Days before check-in, integer >= 0. Unique within the policy.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  daysBefore: number;

  @ApiProperty({ example: 50, description: 'Refund percent, 0-100.' })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  refundPercent: number;
}

/** HTL-09, HTL-10: replaces the hotel's whole policy. */
export class SetHotelPoliciesDto {
  @ApiProperty({ example: '14:00', description: 'Standard check-in time, "HH:mm", hotel local time.' })
  @Matches(TIME_OF_DAY, { message: 'checkInTime must be HH:mm (00:00-23:59)' })
  checkInTime: string;

  @ApiProperty({ example: '12:00', description: 'Standard check-out time, "HH:mm", hotel local time.' })
  @Matches(TIME_OF_DAY, { message: 'checkOutTime must be HH:mm (00:00-23:59)' })
  checkOutTime: string;

  @ApiProperty({
    type: [HotelCancellationTierDto],
    description:
      'Refund tiers. The refund uses the tier with the highest daysBefore that is <= the days left before check-in; none applies = 0% (same rule as FLT-09). An empty list means no refund.',
    example: [
      { daysBefore: 14, refundPercent: 100 },
      { daysBefore: 7, refundPercent: 50 },
      { daysBefore: 0, refundPercent: 0 },
    ],
  })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => HotelCancellationTierDto)
  cancellationTiers: HotelCancellationTierDto[];
}

export class ImageRefDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718', description: 'Use as :imageId to delete the photo.' })
  _id: string;

  @ApiProperty({ example: '/uploads/3f1c2a7e-9a0b-4c55-a6f0-1d2e3f4a5b6c.jpg' })
  url: string;

  @ApiProperty({ example: 'image/jpeg' })
  mimeType: string;

  @ApiProperty({ example: 182044 })
  sizeBytes: number;

  @ApiProperty({ example: 'lobby.jpg' })
  originalName: string;
}

export class HotelPoliciesDto {
  @ApiProperty({ example: '14:00' })
  checkInTime: string;

  @ApiProperty({ example: '12:00' })
  checkOutTime: string;

  @ApiProperty({ type: [HotelCancellationTierDto] })
  cancellationTiers: HotelCancellationTierDto[];
}

export class HotelDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'Nile Garden Hotel' })
  name: string;

  @ApiProperty({ example: '12 River Walk, Garden District, Cairo' })
  address: string;

  @ApiProperty({ example: 'cairo' })
  cityId: string;

  @ApiProperty({ example: 'EG' })
  countryCode: string;

  @ApiProperty({ example: 'A quiet riverside hotel.' })
  description: string;

  @ApiProperty({ type: [ImageRefDto], description: 'At most 5 photos (GEN-08).' })
  images: ImageRefDto[];

  @ApiProperty({ example: 4 })
  starClass: number;

  @ApiProperty({ example: ['Free Wi-Fi', 'Pool'] })
  amenities: string[];

  @ApiProperty({ type: HotelPoliciesDto, description: 'Check-in/out times (HTL-09) and refund tiers (HTL-10).' })
  policies: HotelPoliciesDto;

  @ApiProperty({ example: 4.5, nullable: true, description: 'Average rating; null while unrated (HTL-24).' })
  ratingAvg: number | null;

  @ApiProperty({ example: 12, description: 'Number of ratings (HTL-24).' })
  ratingCount: number;

  @ApiProperty({ example: true, description: 'false = deactivated by an admin (ACC-15): hidden from search.' })
  isActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

/** HTL-01 (admin hotel list, M1 audit F2): filters for GET /api/hotels. */
export class HotelListQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 'nile', description: 'Part of the hotel name, case-insensitive.' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: 'cairo', description: 'Only hotels in this city (GET /api/cities).' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  cityId?: string;

  @ApiPropertyOptional({ example: 'EG', description: 'Only hotels in this country (GET /api/countries).' })
  @IsOptional()
  @Transform(trimUpper)
  @IsString()
  @IsNotEmpty()
  countryCode?: string;

  @ApiPropertyOptional({
    example: false,
    description:
      'Admins only: true = active hotels, false = deactivated ones (ACC-15), omitted = both. Everyone else always sees active hotels only, so false gives them an empty list.',
  })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  isActive?: boolean;
}

/** One row of GET /api/hotels. */
export class HotelListItemDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' }) _id: string;
  @ApiProperty({ example: 'Nile Garden Hotel' }) name: string;
  @ApiProperty({ example: '12 River Walk, Cairo' }) address: string;
  @ApiProperty({ example: 'cairo' }) cityId: string;
  @ApiProperty({ example: 'EG' }) countryCode: string;
  @ApiProperty({ example: 4 }) starClass: number;
  @ApiProperty({ example: '/uploads/abc.jpg', nullable: true, description: 'First photo, or null.' }) imageUrl:
    string | null;
  @ApiProperty({ example: 4.5, nullable: true }) ratingAvg: number | null;
  @ApiProperty({ example: 12 }) ratingCount: number;
  @ApiProperty({ example: true, description: 'false = deactivated (only admins see these).' }) isActive: boolean;
  @ApiProperty() createdAt: Date;
}
