// Owner: Member 7. Request DTOs for Activities and Activity Images (ITN-10, ITN-12, GEN-08).
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/constants';
import { DayParamDto } from './itinerary.dto';

export class ActivityCostDto {
  @ApiProperty({ example: 45, minimum: 0 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ example: 'EUR', enum: SUPPORTED_CURRENCIES })
  @IsIn(SUPPORTED_CURRENCIES as readonly string[], {
    message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
  })
  currency: string;
}

export class CreateActivityDto {
  @ApiProperty({ example: 'Giza Pyramids Guided Tour', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ example: 'Early morning tour with a certified Egyptologist.', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({ example: '08:30', description: '24-hour time HH:mm' })
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'time must be in the format HH:mm' })
  time?: string;

  @ApiPropertyOptional({ type: ActivityCostDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ActivityCostDto)
  cost?: ActivityCostDto;
}

export class UpdateActivityDto extends PartialType(CreateActivityDto) {}

export class ActivityIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60730' })
  @IsMongoId()
  id: string;
}

export class ActivityImageParamDto extends ActivityIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60740' })
  @IsMongoId()
  imageId: string;
}

export class AddActivityParamDto extends DayParamDto {}
