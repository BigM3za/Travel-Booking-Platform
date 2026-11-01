// Owner: Member 7. Request DTOs for Transport Costs (ITN-16, A-47).
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { SUPPORTED_CURRENCIES } from '../../common/constants';

export class CreateTransportCostDto {
  @ApiProperty({ example: 'Flight', maxLength: 50, description: 'Travel mode (e.g. Flight, Train, Bus, Car)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  mode: string;

  @ApiProperty({ example: 'cairo', description: 'Origin city ID from GET /api/cities' })
  @IsString()
  @IsNotEmpty()
  fromCityId: string;

  @ApiProperty({ example: 'paris', description: 'Destination city ID from GET /api/cities' })
  @IsString()
  @IsNotEmpty()
  toCityId: string;

  @ApiProperty({ example: 280, minimum: 0 })
  @IsNumber()
  @Min(0)
  amount: number;

  @ApiProperty({ example: 'EUR', enum: SUPPORTED_CURRENCIES })
  @IsIn(SUPPORTED_CURRENCIES as readonly string[], {
    message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
  })
  currency: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60720', description: 'Day ID this transport belongs to (A-47)' })
  @IsMongoId()
  dayId: string;
}

export class UpdateTransportCostDto extends PartialType(CreateTransportCostDto) {}

export class TransportCostIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60760' })
  @IsMongoId()
  id: string;
}
