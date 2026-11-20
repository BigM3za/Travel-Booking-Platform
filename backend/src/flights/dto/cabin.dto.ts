// Owner: Member 3. FLT-04, FLT-05: request and response DTOs for cabins.
import { ApiProperty, OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsNumber, Min } from 'class-validator';
import { CabinClass } from '../../common/enums';

export class CreateCabinDto {
  @ApiProperty({ enum: CabinClass, example: CabinClass.ECONOMY, description: 'Each class can be used once per flight.' })
  @IsEnum(CabinClass)
  cabinClass: CabinClass;

  @ApiProperty({ example: 180, description: 'Seat count, integer > 0.' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  seatsTotal: number;

  @ApiProperty({ example: 250, description: 'USD fare per adult or child, > 0.' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  price: number;

  @ApiProperty({ example: 1, description: 'Free bags per passenger, integer >= 0.' })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  freeBags: number;

  @ApiProperty({ example: 23, description: 'Max kg per bag, >= 1.' })
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  maxBagKg: number;
}

/** FLT-05: every field optional; the cabin class itself cannot be changed. */
export class UpdateCabinDto extends PartialType(OmitType(CreateCabinDto, ['cabinClass'] as const)) {}

export class CabinDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60799' })
  _id: string;

  @ApiProperty({ enum: CabinClass, example: CabinClass.ECONOMY })
  cabinClass: CabinClass;

  @ApiProperty({ example: 180 })
  seatsTotal: number;

  @ApiProperty({ example: 180, description: 'Free to hold now.' })
  seatsAvailable: number;

  @ApiProperty({ example: 0, description: 'In Pending Payment bookings.' })
  seatsHeld: number;

  @ApiProperty({ example: 0, description: 'In Confirmed or Completed bookings.' })
  seatsBooked: number;

  @ApiProperty({ example: 250 })
  price: number;

  @ApiProperty({ example: 1 })
  freeBags: number;

  @ApiProperty({ example: 23 })
  maxBagKg: number;
}
