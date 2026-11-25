// Owner: Member 5. HTL-11, HTL-12 hotel search; HTL-15, HTL-02 available rooms; ITN-25 itinerary hotels.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, Min, ValidateIf } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { DATE_ONLY } from './availability.dto';
import { exampleDate } from '../../common/swagger/examples';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

/** HTL-11, HTL-12: the guest/room counts, price and rating filters and sort, shared by hotel and itinerary search. */
export class HotelSearchFiltersDto extends ListQueryDto {
  @ApiProperty({ example: 2, minimum: 1, description: 'Number of guests (adults and children).' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  guests: number;

  @ApiPropertyOptional({
    example: 1,
    minimum: 1,
    default: 1,
    description: 'Number of rooms. At most the number of guests.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  rooms: number = 1;

  @ApiPropertyOptional({
    description: 'Inclusive minimum price per night (USD) of the cheapest qualifying room.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({
    description: 'Inclusive maximum price per night (USD) of the cheapest qualifying room.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxPrice?: number;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 5,
    description: 'Minimum average rating 1-5. Unrated hotels are excluded when set.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(5)
  minRating?: number;
}

/** HTL-11: search by city OR country, check-in and check-out. */
export class HotelSearchQueryDto extends HotelSearchFiltersDto {
  @ApiPropertyOptional({
    example: 'cairo',
    description: 'City id (GET /api/cities). Send cityId or countryCode, not both.',
  })
  @ValidateIf((o: HotelSearchQueryDto) => o.countryCode === undefined || o.cityId !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'send cityId or countryCode' })
  cityId?: string;

  @ApiPropertyOptional({
    description: 'Country code (GET /api/countries), e.g. EG. Send cityId or countryCode, not both.',
  })
  @IsOptional()
  @Transform(trimUpper)
  @IsString()
  @IsNotEmpty()
  countryCode?: string;

  @ApiProperty({
    example: exampleDate(10),
    description: 'Check-in date (YYYY-MM-DD). Not before today in the hotel city.',
  })
  @Matches(DATE_ONLY, { message: 'checkIn must be a date in YYYY-MM-DD format' })
  checkIn: string;

  @ApiProperty({ example: exampleDate(13), description: 'Check-out date (YYYY-MM-DD), after check-in.' })
  @Matches(DATE_ONLY, { message: 'checkOut must be a date in YYYY-MM-DD format' })
  checkOut: string;
}

/** HTL-15, GEN-05: the dates of the stay plus the shared page, limit and sort (sort: pricePerNight, default cheapest first). */
export class AvailableRoomsQueryDto extends ListQueryDto {
  @ApiProperty({ example: exampleDate(10), description: 'Check-in date (YYYY-MM-DD).' })
  @Matches(DATE_ONLY, { message: 'checkIn must be a date in YYYY-MM-DD format' })
  checkIn: string;

  @ApiProperty({ example: exampleDate(13), description: 'Check-out date (YYYY-MM-DD), after check-in.' })
  @Matches(DATE_ONLY, { message: 'checkOut must be a date in YYYY-MM-DD format' })
  checkOut: string;
}

/** HTL-02: dates are optional on the hotel page; with both, the page also lists the free rooms. */
export class HotelDetailsQueryDto {
  @ApiPropertyOptional({
    example: exampleDate(10),
    description: 'With checkOut: also list the rooms free for these dates.',
  })
  @ValidateIf((o: HotelDetailsQueryDto) => o.checkOut !== undefined || o.checkIn !== undefined)
  @Matches(DATE_ONLY, { message: 'checkIn must be a date in YYYY-MM-DD format' })
  checkIn?: string;

  @ApiPropertyOptional({ example: exampleDate(13) })
  @ValidateIf((o: HotelDetailsQueryDto) => o.checkOut !== undefined || o.checkIn !== undefined)
  @Matches(DATE_ONLY, { message: 'checkOut must be a date in YYYY-MM-DD format' })
  checkOut?: string;
}

/** ITN-25: which city group, plus the shared filters. */
export class ItineraryHotelsQueryDto extends HotelSearchFiltersDto {
  @ApiProperty({
    example: 1,
    minimum: 1,
    description: "City group number, 1 = the first group in the itinerary's cityGroups (GET /api/itineraries/:id).",
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  group: number;
}

export class AvailableRoomDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60718', description: 'roomId for POST /api/hotel-bookings.' })
  _id: string;
  @ApiProperty({ example: '101' }) name: string;
  @ApiProperty({ example: 'Double' }) type: string;
  @ApiProperty({ example: 1 }) beds: number;
  @ApiProperty({ example: 2 }) maxOccupancy: number;
  @ApiProperty({ example: 90 }) pricePerNight: number;
  @ApiProperty({ example: 270, description: 'pricePerNight x nights.' }) totalPrice: number;
}

/** HTL-15, GEN-05: the stay, then one page of the free rooms in the shared envelope (items, page, limit, total, totalPages). */
export class AvailableRoomsPageDto {
  @ApiProperty() hotelId: string;
  @ApiProperty({ example: '2026-12-20' }) checkIn: string;
  @ApiProperty({ example: '2026-12-23' }) checkOut: string;
  @ApiProperty({ example: 3 }) nights: number;
  @ApiProperty({ example: 'USD' }) currency: string;
  @ApiProperty({ type: [AvailableRoomDto], description: 'This page of the free rooms, cheapest first by default.' })
  items: AvailableRoomDto[];
  @ApiProperty({ example: 1 }) page: number;
  @ApiProperty({ example: 10 }) limit: number;
  @ApiProperty({ example: 4, description: 'Number of rooms free for the whole stay.' }) total: number;
  @ApiProperty({ example: 1 }) totalPages: number;
}

export class HotelSearchResultDto {
  @ApiProperty() _id: string;
  @ApiProperty({ example: 'Nile Garden Hotel' }) name: string;
  @ApiProperty({ example: '12 River Walk, Cairo' }) address: string;
  @ApiProperty({ example: 'cairo' }) cityId: string;
  @ApiProperty({ example: 'EG' }) countryCode: string;
  @ApiProperty({ example: 4 }) starClass: number;
  @ApiProperty({ example: ['Pool'] }) amenities: string[];
  @ApiProperty({ example: '/uploads/abc.jpg', nullable: true, description: 'First photo, or null.' }) imageUrl:
    string | null;
  @ApiProperty({ example: 4.5, nullable: true }) ratingAvg: number | null;
  @ApiProperty({ example: 12 }) ratingCount: number;
  @ApiProperty({ example: 90, description: 'Price per night of the cheapest qualifying room (HTL-12, A-504).' })
  pricePerNight: number;
  @ApiProperty({ example: 3 }) nights: number;
  @ApiProperty({ example: 4, description: 'Rooms free for the whole stay.' }) freeRooms: number;
  @ApiProperty({ example: 'USD' }) currency: string;
}
