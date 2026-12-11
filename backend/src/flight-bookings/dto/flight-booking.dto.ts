import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { BookingStatus, CabinClass, PassengerType, PaymentStatus, RefundStatus, TripType } from '../../common/enums';

export class FlightBookingSegmentRequestDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  @IsMongoId()
  flightId: string;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345679' })
  @IsMongoId()
  cabinId: string;

  @ApiPropertyOptional({ enum: CabinClass })
  @IsOptional()
  @IsEnum(CabinClass)
  cabinClass?: CabinClass;
}

export class PassengerCountsDto {
  @ApiProperty({ minimum: 1, example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  adults: number;

  @ApiPropertyOptional({ minimum: 0, default: 0, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  children = 0;

  @ApiPropertyOptional({ minimum: 0, default: 0, example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  infants = 0;
}

export class HoldFlightBookingDto {
  @ApiProperty({ enum: TripType, example: TripType.ONE_WAY })
  @IsEnum(TripType)
  tripType: TripType;

  @ApiProperty({ type: FlightBookingSegmentRequestDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ValidateNested({ each: true })
  @Type(() => FlightBookingSegmentRequestDto)
  segments: FlightBookingSegmentRequestDto[];

  @ApiProperty({ type: PassengerCountsDto })
  @ValidateNested()
  @Type(() => PassengerCountsDto)
  passengerCounts: PassengerCountsDto;
}

export class ExtraBagDto {
  @ApiProperty({ minimum: 0.1, example: 12.5 })
  @Type(() => Number)
  @Min(0.1)
  weightKg: number;
}

export class PassengerDetailsDto {
  @ApiProperty({ enum: PassengerType, example: PassengerType.ADULT })
  @IsEnum(PassengerType)
  type: PassengerType;

  @ApiProperty({ example: 'Test Passenger' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  fullName: string;

  @ApiProperty({ example: '1998-04-15' })
  @IsDateString()
  dateOfBirth: string;

  @ApiProperty({ example: 'P1234567' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  documentNumber: string;

  @ApiPropertyOptional({ type: ExtraBagDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExtraBagDto)
  extraBags?: ExtraBagDto[];
}

export class CompleteFlightBookingDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  @IsMongoId()
  bookingId: string;

  @ApiProperty({ type: PassengerDetailsDto, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PassengerDetailsDto)
  passengers: PassengerDetailsDto[];
}

export class FlightBookingListQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ enum: ['UPCOMING', 'PAST', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['UPCOMING', 'PAST', 'CANCELLED'])
  group?: 'UPCOMING' | 'PAST' | 'CANCELLED';

  @ApiPropertyOptional({ enum: [BookingStatus.EXPIRED] })
  @IsOptional()
  @IsIn([BookingStatus.EXPIRED])
  status?: BookingStatus.EXPIRED;
}

export class BookingIdParamDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  @IsMongoId()
  id: string;
}

export class CancelFlightBookingDto {
  @ApiProperty({
    description: 'Send false to preview the refund, then confirm with the exact preview amount and percent.',
    example: false,
  })
  @IsBoolean()
  confirm: boolean;

  @ApiPropertyOptional({
    minimum: 0,
    example: 100,
    description: 'Required on confirmation; must match the preview amount.',
  })
  @ValidateIf((dto: CancelFlightBookingDto) => dto.confirm)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedRefundAmount?: number;

  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    example: 50,
    description: 'Required on confirmation; must match the preview percent.',
  })
  @ValidateIf((dto: CancelFlightBookingDto) => dto.confirm)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  expectedRefundPercent?: number;
}

export class FlightBookingCancellationResponseDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  bookingId: string;

  @ApiProperty({ enum: BookingStatus, example: BookingStatus.CONFIRMED })
  status: BookingStatus;

  @ApiProperty({ example: false, description: 'True when cancellation still requires explicit confirmation.' })
  confirmationRequired: boolean;

  @ApiProperty({ example: 75 })
  refundPercent: number;

  @ApiProperty({ example: 315.5 })
  refundAmount: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiPropertyOptional({ example: 10 })
  daysBefore?: number;

  @ApiPropertyOptional({ example: '665f1c2a8b7e4f0012345680' })
  refundId?: string;
}

export class FlightBookingSegmentSummaryDto {
  @ApiProperty({ enum: ['OUTBOUND', 'RETURN'] })
  direction: string;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  flightId: string;

  @ApiProperty({ example: 'SPX101' })
  flightNumber: string;

  @ApiProperty({ example: 'CAI' })
  departureAirport: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport: string;

  @ApiProperty()
  departureAt: Date;

  @ApiProperty()
  arrivalAt: Date;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-01T10:00' })
  departureLocalTime: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-01T14:30' })
  arrivalLocalTime: string | null;

  @ApiProperty({ enum: CabinClass })
  cabinClass: CabinClass;
}

export class FlightPricingResponseDto {
  @ApiProperty({ example: 400 })
  fareTotal: number;

  @ApiProperty({ example: 20 })
  baggageTotal: number;

  @ApiProperty({ example: 420 })
  total: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;
}

export class FlightBookingHoldSegmentResponseDto {
  @ApiProperty({ enum: ['OUTBOUND', 'RETURN'] })
  direction: string;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  flightId: string;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345679' })
  cabinId: string;

  @ApiProperty({ enum: CabinClass })
  cabinClass: CabinClass;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345680' })
  airlineId: string;

  @ApiProperty({ example: 'SPX101' })
  flightNumber: string;

  @ApiProperty({ example: 'CAI' })
  departureAirport: string;

  @ApiProperty({ example: 'LHR' })
  arrivalAirport: string;

  @ApiProperty()
  departureAt: Date;

  @ApiProperty()
  arrivalAt: Date;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-01T10:00' })
  departureLocalTime: string | null;

  @ApiProperty({ type: String, nullable: true, example: '2026-12-01T14:30' })
  arrivalLocalTime: string | null;

  @ApiProperty({ example: 200 })
  unitFare: number;

  @ApiProperty({ example: 1 })
  freeBags: number;

  @ApiProperty({ example: 23 })
  maxBagKg: number;
}

export class FlightBookingHoldResponseDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345681' })
  id: string;

  @ApiProperty({ enum: BookingStatus, example: BookingStatus.PENDING_PAYMENT })
  status: BookingStatus;

  @ApiProperty({ enum: TripType })
  tripType: TripType;

  @ApiProperty({ type: FlightBookingHoldSegmentResponseDto, isArray: true })
  segments: FlightBookingHoldSegmentResponseDto[];

  @ApiProperty({ type: PassengerCountsDto })
  passengerCounts: PassengerCountsDto;

  @ApiProperty({ example: 2 })
  seatCount: number;

  @ApiProperty({ type: FlightPricingResponseDto })
  pricing: FlightPricingResponseDto;

  @ApiProperty()
  expiresAt: Date;
}

export class FlightBookingListItemDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiPropertyOptional({ example: 'FB-7KQ2MX' })
  reference?: string;

  @ApiProperty({ enum: ['UPCOMING', 'PAST', 'CANCELLED', 'EXPIRED'] })
  group: 'UPCOMING' | 'PAST' | 'CANCELLED' | 'EXPIRED';

  @ApiProperty({ enum: ['PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED', 'EXPIRED', 'CANCELLED'] })
  status: string;

  @ApiProperty({ enum: TripType })
  tripType: TripType;

  @ApiProperty({ type: FlightBookingSegmentSummaryDto, isArray: true })
  segments: FlightBookingSegmentSummaryDto[];

  @ApiProperty({ example: 2 })
  passengerCount: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiProperty({ example: 420 })
  total: number;

  @ApiProperty()
  firstDepartureAt: Date;
}

export class FlightBookingPassengerDto {
  @ApiProperty({ enum: PassengerType })
  type: PassengerType;

  @ApiProperty({ example: 'Test Passenger' })
  fullName: string;

  @ApiProperty({ example: '1998-04-15' })
  dateOfBirth: Date;

  @ApiProperty({ type: ExtraBagDto, isArray: true })
  extraBags: ExtraBagDto[];
}

export class FlightBookingDetailDto extends FlightBookingListItemDto {
  @ApiProperty({ type: PassengerCountsDto })
  passengerCounts: PassengerCountsDto;

  @ApiProperty({ type: FlightBookingPassengerDto, isArray: true })
  passengers: FlightBookingPassengerDto[];

  @ApiProperty()
  expiresAt: Date;

  @ApiPropertyOptional()
  confirmedAt?: Date;

  @ApiPropertyOptional()
  completedAt?: Date;

  @ApiProperty()
  pricing: FlightPricingResponseDto;

  @ApiProperty({ type: () => FlightBookingPaymentStatusDto, nullable: true })
  payment: FlightBookingPaymentStatusDto | null;

  @ApiProperty({ type: () => FlightBookingRefundStatusDto, nullable: true })
  refund: FlightBookingRefundStatusDto | null;
}

export class FlightBookingPaymentStatusDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ enum: Object.values(PaymentStatus) })
  status: string;

  @ApiProperty({ example: 420 })
  amount: number;

  @ApiProperty({ example: 'EGP' })
  currency: string;

  @ApiPropertyOptional({ nullable: true })
  succeededAt?: Date | null;
}

export class FlightBookingRefundStatusDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ enum: Object.values(RefundStatus) })
  status: string;

  @ApiProperty({ example: 210 })
  amount: number;

  @ApiProperty({ example: 50 })
  refundPercent: number;

  @ApiPropertyOptional()
  failureMessage?: string;
}
