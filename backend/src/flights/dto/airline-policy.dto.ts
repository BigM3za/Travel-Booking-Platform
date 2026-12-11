// Owner: Member 3. FLT-08, FLT-09: request DTOs for airline baggage and cancellation policies.
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsNumber,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** FLT-08: extra bags. */
export class SetBaggagePolicyDto {
  @ApiProperty({ example: 25, description: 'EGP per extra bag, greater than 0.' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  extraBagPrice: number;

  @ApiProperty({ example: 2, description: 'Max extra bags per passenger, integer >= 0.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxExtraBags: number;
}

export class CancellationTierDto {
  @ApiProperty({ example: 7, description: 'Days before departure, integer >= 0.' })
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

/** FLT-09: replaces the whole list of tiers. An empty list means a 0% refund. */
export class SetCancellationPolicyDto {
  @ApiProperty({
    type: [CancellationTierDto],
    example: [
      { daysBefore: 14, refundPercent: 100 },
      { daysBefore: 7, refundPercent: 50 },
      { daysBefore: 0, refundPercent: 0 },
    ],
  })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CancellationTierDto)
  tiers: CancellationTierDto[];
}
