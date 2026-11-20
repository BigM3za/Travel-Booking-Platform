// Owner: Member 3. ITN-26: query and params for GET /api/itineraries/:id/flights.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsMongoId, IsNumber, IsOptional, Matches, Min } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { CabinClass, TripType } from '../../common/enums';

const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ItineraryFlightsParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60740', description: 'Itinerary id' })
  @IsMongoId()
  id: string;
}

export class ItineraryFlightsQueryDto extends ListQueryDto {
  @ApiProperty({ example: 'CAI', description: 'Origin airport (IATA code from GET /api/airports).' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'from must be a 3-letter IATA code, e.g. CAI' })
  from: string;

  @ApiPropertyOptional({ example: '2030-06-10', description: "Outbound local date. Defaults to the itinerary's start date." })
  @IsOptional()
  @Transform(trim)
  @Matches(DATE, { message: 'departureDate must look like 2030-06-10' })
  departureDate?: string;

  @ApiPropertyOptional({
    enum: TripType,
    description: 'ONE_WAY (default) or ROUND_TRIP. A returnDate also makes it a round trip.',
  })
  @IsOptional()
  @IsEnum(TripType)
  tripType?: TripType;

  @ApiPropertyOptional({
    example: '2030-06-17',
    description: "Return local date. For a round trip it defaults to the date of the itinerary's last day.",
  })
  @IsOptional()
  @Transform(trim)
  @Matches(DATE, { message: 'returnDate must look like 2030-06-17' })
  returnDate?: string;

  @ApiPropertyOptional({ example: 1, default: 1, description: 'Adults (12+). At least 1.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  adults: number = 1;

  @ApiPropertyOptional({ example: 0, default: 0, description: 'Children (2-11).' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  children: number = 0;

  @ApiPropertyOptional({ example: 0, default: 0, description: 'Infants (under 2). Not more than adults.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  infants: number = 0;

  @ApiPropertyOptional({ enum: CabinClass, description: 'Only this cabin class (FLT-12c).' })
  @IsOptional()
  @IsEnum(CabinClass)
  cabinClass?: CabinClass;

  @ApiPropertyOptional({ example: 100, description: 'Inclusive minimum total price for the party, USD (FLT-15).' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ example: 500, description: 'Inclusive maximum total price for the party, USD (FLT-15).' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;
}