import { ApiProperty } from '@nestjs/swagger';
import { RefundStatus } from '../enums';

/** The owner-visible refund summary embedded in a cancelled booking detail. */
export class BookingRefundDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345680' })
  id: string;

  @ApiProperty({ enum: RefundStatus })
  status: RefundStatus;

  @ApiProperty({ example: 120 })
  amount: number;

  @ApiProperty({ example: 'USD' })
  currency: string;
}
