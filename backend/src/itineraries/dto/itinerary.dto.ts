// Owner: Member 7. Request DTOs for itineraries and their days (ITN-01, ITN-03, ITN-05, ITN-08, ITN-20).
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { LIMITS, SUPPORTED_CURRENCIES } from '../../common/constants';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { Visibility } from '../../common/enums';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Params ----------

export class ItineraryIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  @IsMongoId()
  id: string;
}

export class DayParamDto extends ItineraryIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60720' })
  @IsMongoId()
  dayId: string;
}

// ---------- Itinerary ----------

export class CreateItineraryDto {
  @ApiProperty({ example: 'Two weeks in Egypt and France', maxLength: LIMITS.itineraryTitleMax })
  @IsString()
  @IsNotEmpty()
  @MaxLength(LIMITS.itineraryTitleMax)
  title: string;

  @ApiProperty({ example: ['EG', 'FR'], description: 'At least one country code from GET /api/countries.' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsString({ each: true })
  countries: string[];

  @ApiProperty({ example: '2026-12-20', description: 'Date of day 1 (YYYY-MM-DD).' })
  @Matches(DATE_ONLY, { message: 'startDate must be a date in the format YYYY-MM-DD' })
  @IsDateString({ strict: true })
  startDate: string;

  @ApiPropertyOptional({ enum: Visibility, default: Visibility.PRIVATE, description: 'Private by default (ITN-01).' })
  @IsOptional()
  @IsEnum(Visibility)
  visibility?: Visibility;
}

/** Every field optional. Changing visibility here is ITN-20. */
export class UpdateItineraryDto extends PartialType(CreateItineraryDto) {}

// ---------- Days ----------

export class AddDayDto {
  @ApiProperty({ example: 'cairo', description: 'A city ID from GET /api/cities (ITN-09: every day needs a city).' })
  @IsString()
  @IsNotEmpty()
  cityId: string;

  @ApiPropertyOptional({ example: 'Pyramids in the morning, Khan el-Khalili at night.', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @ApiPropertyOptional({ example: 2, description: 'Where to insert the day (1 = first). Default: at the end.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMITS.itineraryMaxDays)
  position?: number;
}

export class UpdateDayDto {
  @ApiPropertyOptional({ example: 'luxor' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  cityId?: string;

  @ApiPropertyOptional({ example: 'Valley of the Kings.', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

export class ReorderDayDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60720', description: 'The day to move.' })
  @IsMongoId()
  dayId: string;

  @ApiProperty({ example: 1, description: 'Its new position (1 = first).' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMITS.itineraryMaxDays)
  position: number;
}

// ---------- Budget Summary (ITN-18) ----------

export class BudgetSummaryQueryDto {
  @ApiPropertyOptional({
    example: 'EUR',
    enum: SUPPORTED_CURRENCIES,
    description: 'Target currency for the budget summary (defaults to user preferredCurrency or USD)',
  })
  @IsOptional()
  @IsString()
  currency?: string;
}

// ---------- Public Search (ITN-21) ----------

export class PublicItinerarySearchQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ example: 'Egypt', description: 'Keyword search matching title, country or city' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ example: 'EG', description: 'Country code from GET /api/countries' })
  @IsOptional()
  @IsString()
  country?: string;

  @ApiPropertyOptional({ example: 'cairo', description: 'City ID from GET /api/cities' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 3, minimum: 1, description: 'Minimum number of days' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minDays?: number;

  @ApiPropertyOptional({ example: 14, maximum: LIMITS.itineraryMaxDays, description: 'Maximum number of days' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMITS.itineraryMaxDays)
  maxDays?: number;
}

