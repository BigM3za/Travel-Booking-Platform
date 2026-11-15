import { ApiProperty } from '@nestjs/swagger';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { BookingStatus, CabinClass, PassengerType } from '../../common/enums';

export class FlightModeratorBookingListQueryDto extends ListQueryDto {
}

export class FlightModeratorPassengerDto {
  @ApiProperty({ example: 'Test Passenger' })
  fullName: string;

  @ApiProperty({ enum: PassengerType })
  type: PassengerType;
}

export class FlightModeratorBookingItemDto {
  @ApiProperty({ example: 'FB-7KQ2MX' })
  reference?: string;

  @ApiProperty({ type: FlightModeratorPassengerDto, isArray: true })
  passengers: FlightModeratorPassengerDto[];

  @ApiProperty({ enum: CabinClass, isArray: true })
  cabins: CabinClass[];

  @ApiProperty({ example: 2 })
  seats: number;

  @ApiProperty({ enum: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED] })
  status: BookingStatus.CONFIRMED | BookingStatus.COMPLETED | BookingStatus.CANCELLED;
}

export class FlightModeratorCabinAvailabilityDto {
  @ApiProperty({ enum: CabinClass })
  cabinClass: CabinClass;

  @ApiProperty({ example: 8 })
  seatsRemaining: number;
}

export class FlightModeratorBookingsResponseDto {
  @ApiProperty({ type: FlightModeratorBookingItemDto, isArray: true })
  items: FlightModeratorBookingItemDto[];

  @ApiProperty({ type: FlightModeratorCabinAvailabilityDto, isArray: true })
  seatsRemaining: FlightModeratorCabinAvailabilityDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 1 })
  total: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}
