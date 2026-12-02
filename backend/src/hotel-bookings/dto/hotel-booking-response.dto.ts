// Owner: Member 6. Swagger response models for the hotel-booking routes (HTL-16, HTL-17, HTL-20, HTL-22, PAY-03).
// They describe what the service returns; the service still decides every value.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingStatus, CancelledBy, ExpiryReason, PaymentStatus, RefundStatus } from '../../common/enums';

export class HotelReservedRoomDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  roomId: string;

  @ApiProperty({ example: 'Deluxe King' })
  roomName: string;

  @ApiProperty({ example: 'DOUBLE' })
  roomType: string;

  @ApiProperty({ example: 2 })
  maxOccupancy: number;

  @ApiProperty({ example: 120, description: 'USD per night at hold time.' })
  pricePerNight: number;

  @ApiProperty({ example: 2 })
  adults: number;

  @ApiProperty({ type: Number, isArray: true, example: [7] })
  childrenAges: number[];

  @ApiProperty({ example: 360, description: 'nights x pricePerNight, USD.' })
  subtotal: number;
}

export class HotelCancellationTierDto {
  @ApiProperty({ example: 7 })
  daysBefore: number;

  @ApiProperty({ example: 100 })
  refundPercent: number;
}

export class HotelPolicySnapshotDto {
  @ApiProperty({ type: HotelCancellationTierDto, isArray: true })
  cancellationTiers: HotelCancellationTierDto[];

  @ApiProperty({ example: '14:00' })
  checkInTime: string;

  @ApiProperty({ example: '12:00' })
  checkOutTime: string;
}

export class HotelPolicyAcceptanceDto {
  @ApiProperty()
  acceptedAt: Date;

  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Copy of the policies the user accepted.' })
  policySnapshot: Record<string, unknown>;
}

export class HotelCancellationDto {
  @ApiProperty()
  cancelledAt: Date;

  @ApiProperty({ enum: Object.values(CancelledBy) })
  cancelledBy: CancelledBy;

  @ApiPropertyOptional({ example: 10 })
  daysBefore?: number;

  @ApiProperty({ example: 50 })
  refundPercent: number;

  @ApiProperty({ example: 180 })
  refundAmount: number;

  @ApiPropertyOptional({ example: '665f1c2a8b7e4f0012345678' })
  refundId?: string;

  @ApiPropertyOptional()
  reason?: string;
}

/** A reservation as stored, without payment data: returned by the hold, the lists and the moderator view. */
export class HotelBookingDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  _id: string;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  userId: string;

  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  hotelId: string;

  @ApiProperty({ example: 'Nile View Hotel' })
  hotelName: string;

  @ApiProperty({ example: 'EG-CAI' })
  cityId: string;

  @ApiProperty({ enum: Object.values(BookingStatus) })
  status: BookingStatus;

  @ApiProperty({ example: '2026-12-20T00:00:00.000Z', description: 'Calendar date as UTC midnight.' })
  checkIn: Date;

  @ApiProperty({ example: '2026-12-23T00:00:00.000Z', description: 'Calendar date as UTC midnight.' })
  checkOut: Date;

  @ApiProperty({ example: 3 })
  nights: number;

  @ApiProperty({ type: HotelReservedRoomDto, isArray: true })
  rooms: HotelReservedRoomDto[];

  @ApiProperty({ example: 360, description: 'USD, set by the server.' })
  total: number;

  @ApiProperty({ example: 'USD' })
  currency: string;

  @ApiProperty({ type: HotelPolicySnapshotDto })
  policySnapshot: HotelPolicySnapshotDto;

  @ApiPropertyOptional({ type: HotelPolicyAcceptanceDto })
  policyAcceptance?: HotelPolicyAcceptanceDto;

  @ApiProperty({ description: 'End of the 10-minute hold; meaningful only while PENDING_PAYMENT.' })
  expiresAt: Date;

  @ApiPropertyOptional({ enum: Object.values(ExpiryReason) })
  expiryReason?: ExpiryReason;

  @ApiPropertyOptional({ example: 'HB-7KQ2MX' })
  reference?: string;

  @ApiPropertyOptional()
  confirmedAt?: Date;

  @ApiPropertyOptional()
  completedAt?: Date;

  @ApiPropertyOptional({ type: HotelCancellationDto })
  cancellation?: HotelCancellationDto;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class HotelBookingListItemDto extends HotelBookingDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ enum: ['UPCOMING', 'PAST', 'CANCELLED', 'EXPIRED'] })
  group: 'UPCOMING' | 'PAST' | 'CANCELLED' | 'EXPIRED';
}

/** HTL-22: a reservation in the hotel moderator's list, with the guest's name (A-605). */
export class HotelReservationItemDto extends HotelBookingDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ type: String, nullable: true, example: 'Sara Demo', description: "The guest's account name; null if the account no longer exists." })
  guestName: string | null;
}

/** PAY-03: the latest payment attempt for the booking. Never includes Stripe secrets or card data. */
export class HotelBookingPaymentStatusDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ enum: Object.values(PaymentStatus) })
  status: string;

  @ApiProperty({ example: 360 })
  amount: number;

  @ApiProperty({ example: 'USD' })
  currency: string;

  @ApiPropertyOptional({ nullable: true })
  succeededAt?: Date | null;
}

/** PAY-03: the latest refund for the booking. */
export class HotelBookingRefundStatusDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ enum: Object.values(RefundStatus) })
  status: string;

  @ApiProperty({ example: 180 })
  amount: number;

  @ApiProperty({ example: 50 })
  refundPercent: number;

  @ApiPropertyOptional()
  failureMessage?: string;
}

export class HotelBookingDetailDto extends HotelBookingDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' })
  id: string;

  @ApiProperty({ type: () => HotelBookingPaymentStatusDto, nullable: true })
  payment: HotelBookingPaymentStatusDto | null;

  @ApiProperty({ type: () => HotelBookingRefundStatusDto, nullable: true })
  refund: HotelBookingRefundStatusDto | null;
}
