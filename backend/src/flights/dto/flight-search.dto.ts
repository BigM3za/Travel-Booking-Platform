// Owner: Member 3. FLT-11, FLT-12 (a, c), FLT-15: query and response DTOs for flight search.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsIn, IsInt, IsNumber, IsOptional, Matches, Max, Min } from 'class-validator';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../common/constants';
import { CabinClass, TripType } from '../../common/enums';
import { FlightAirlineDto, FlightEndpointDto } from './flight-details.dto';

const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class FlightSearchQueryDto {
  @ApiProperty({ example: 'CAI', description: 'Departure airport (IATA code from GET /api/airports).' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'from must be a 3-letter IATA code, e.g. CAI' })
  from: string;

  @ApiProperty({ example: 'DXB', description: 'Arrival airport (IATA code).' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'to must be a 3-letter IATA code, e.g. DXB' })
  to: string;

  @ApiProperty({ example: '2030-06-10', description: 'Local date at the departure airport, YYYY-MM-DD.' })
  @Transform(trim)
  @Matches(DATE, { message: 'departureDate must look like 2030-06-10' })
  departureDate: string;

  @ApiPropertyOptional({ example: '2030-06-17', description: 'Local date at the return departure airport. Makes it a round trip (FLT-12a).' })
  @IsOptional()
  @Transform(trim)
  @Matches(DATE, { message: 'returnDate must look like 2030-06-17' })
  returnDate?: string;

  @ApiPropertyOptional({ example: 1, default: 1, description: 'Adults (12+). At least 1.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9)
  adults: number = 1;

  @ApiPropertyOptional({ example: 0, default: 0, description: 'Children (2-11). They pay the fare and take a seat.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9)
  children: number = 0;

  @ApiPropertyOptional({ example: 0, default: 0, description: 'Infants (under 2): 10% of the fare, no seat. Not more than adults.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9)
  infants: number = 0;

  @ApiPropertyOptional({ enum: CabinClass, description: 'Only this cabin class (FLT-12c).' })
  @IsOptional()
  @IsEnum(CabinClass)
  cabinClass?: CabinClass;

  @ApiPropertyOptional({ example: 100, description: 'Inclusive minimum total price for the whole party, USD (FLT-15).' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ example: 500, description: 'Inclusive maximum total price for the whole party, USD (FLT-15).' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({ enum: ['price', 'duration', 'departure'], default: 'departure' })
  @IsOptional()
  @IsIn(['price', 'duration', 'departure'])
  sort: 'price' | 'duration' | 'departure' = 'departure';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  order: 'asc' | 'desc' = 'asc';

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ default: DEFAULT_PAGE_SIZE, minimum: 1, maximum: MAX_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit: number = DEFAULT_PAGE_SIZE;
}

export class SearchCabinDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60799' })
  _id: string;

  @ApiProperty({ enum: CabinClass, example: CabinClass.ECONOMY })
  cabinClass: CabinClass;

  @ApiProperty({ example: 250, description: 'USD fare per adult or child seat.' })
  pricePerSeat: number;

  @ApiProperty({ example: 520, description: 'USD total for the whole party, infants at 10%.' })
  totalPrice: number;

  @ApiProperty({ example: 12, description: 'Seats that can still be booked.' })
  seatsRemaining: number;

  @ApiProperty({ example: { freeBags: 1, maxBagKg: 23 } })
  baggage: { freeBags: number; maxBagKg: number };
}

export class FlightSearchResultDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718' })
  _id: string;

  @ApiProperty({ example: 'MS777' })
  flightNumber: string;

  @ApiProperty({ type: FlightAirlineDto })
  airline: FlightAirlineDto;

  @ApiProperty({ type: FlightEndpointDto })
  departure: FlightEndpointDto;

  @ApiProperty({ type: FlightEndpointDto })
  arrival: FlightEndpointDto;

  @ApiProperty({ example: 240 })
  durationMinutes: number;

  @ApiProperty({ example: 520, description: 'Cheapest qualifying cabin total for the party.' })
  fromPrice: number;

  @ApiProperty({ example: 'USD' })
  currency: string;

  @ApiProperty({ type: [SearchCabinDto], description: 'Qualifying cabins, cheapest first.' })
  cabins: SearchCabinDto[];
}

export class FlightSearchPageDto {
  @ApiProperty({ type: [FlightSearchResultDto] })
  items: FlightSearchResultDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 3 })
  total: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

export class FlightSearchResponseDto {
  @ApiProperty({ enum: TripType, example: TripType.ROUND_TRIP })
  tripType: TripType;

  @ApiProperty({ type: FlightSearchPageDto })
  outbound: FlightSearchPageDto;

  @ApiPropertyOptional({ type: FlightSearchPageDto, description: 'Only for a round trip (returnDate given).' })
  return?: FlightSearchPageDto;
}