import { ApiProperty } from '@nestjs/swagger';

export class CancelFlightResponseDto {
  @ApiProperty() flightId!: string;
  @ApiProperty({ example: 'CANCELLED' }) status!: string;
  @ApiProperty({ description: 'Pending Payment bookings expired and their seats released' }) expiredBookings!: number;
  @ApiProperty({ description: 'Confirmed bookings cancelled' }) cancelledBookings!: number;
  @ApiProperty({ description: 'Refund records created (100% for provider cancellations)' }) refundsCreated!: number;
}