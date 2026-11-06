// Owner: Member 7. Request DTOs for Budget Entries (ITN-14).
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEnum, IsIn, IsMongoId, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/constants';
import { BudgetCategory } from '../../common/enums';
import { DayParamDto } from './itinerary.dto';

export class CreateBudgetEntryDto {
  @ApiProperty({ enum: BudgetCategory, example: BudgetCategory.FOOD })
  @IsEnum(BudgetCategory)
  category: BudgetCategory;

  @ApiProperty({ example: 35.5, minimum: 0 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ example: 'EUR', enum: SUPPORTED_CURRENCIES })
  @IsIn(SUPPORTED_CURRENCIES as readonly string[], {
    message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
  })
  currency: string;

  @ApiPropertyOptional({ example: 'Lunch near the museum', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;
}

export class UpdateBudgetEntryDto extends PartialType(CreateBudgetEntryDto) {}

export class BudgetIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60750' })
  @IsMongoId()
  id: string;
}

export class AddBudgetParamDto extends DayParamDto {}
