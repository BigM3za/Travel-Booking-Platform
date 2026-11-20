// Owner: Member 3. FLT-11, FLT-12 (a, c), FLT-15: query and response DTOs for flight search.
// The query extends the shared ListQueryDto (page, limit, sort). sort: price, duration or departure, "-" = descending.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsNumber, IsOptional, Matches, Min } from 'class-validator';
import { CabinClass, TripType } from '../../common/enums';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { FlightAirlineDto, FlightEndpointDto } from './flight-details.dto';
import { exampleDate } from '../../common/swagger/examples';

const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class FlightSearchQueryDto extends ListQueryDto {
  @ApiProperty({ example: 'CAI', description: 'Departure airport (IATA code from GET /api/airports).' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'from must be a 3-letter IATA code, e.g. CAI' })
  from: string;

  @ApiProperty({ example: 'DXB', description: 'Arrival airport (IATA code).' })
  @Transform(trimUpper)
  @Matches(/^[A-Z]{3}$/, { message: 'to must be a 3-letter IATA code, e.g. DXB' })
  to: string;

  @ApiProperty({ example: exampleDate(10), description: 'Local date at the departure airport, YYYY-MM-DD.' })
  @Transform(trim)
  @Matches(DATE, { message: 'departureDate must look like 2030-06-10' })
  departureDate: string;

  @ApiPropertyOptional({ description: 'Local date at the return departure airport, YYYY-MM-DD. Makes it a round trip (FLT-12a).' })
  @IsOptional()
  @Transform(trim)
  @Matches(DATE, { message: 'returnDate must look like 2030-06-17' })
  returnDate?: string;

  @ApiPropertyOptional({ example: 1, default: 1, description: 'Adults (12+). At least 1. No maximum.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  adults: number = 1;

  @ApiPropertyOptional({ example: 0, default: 0, description: 'Children (2-11). They pay the fare and take a seat.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  children: number = 0;

  @ApiPropertyOptional({ example: 0, default: 0, description: 'Infants (under 2): 10% of the fare, no seat. Not more than adults.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  infants: number = 0;

  @ApiPropertyOptional({ enum: CabinClass, description: 'Only this cabin class (FLT-12c).' })
  @IsOptional()
  @IsEnum(CabinClass)
  cabinClass?: CabinClass;

  @ApiPropertyOptional({ description: 'Inclusive minimum total price for the whole party, USD (FLT-15).' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ description: 'Inclusive maximum total price for the whole party, USD (FLT-15).' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;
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