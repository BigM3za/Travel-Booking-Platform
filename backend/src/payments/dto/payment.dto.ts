import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsMongoId, Matches } from 'class-validator';
import { BookingType } from '../../common/enums';

export class CreatePaymentDto {
  @ApiProperty({ enum: BookingType }) @IsEnum(BookingType) bookingType: BookingType;
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' }) @IsMongoId() bookingId: string;
  @ApiProperty({ example: 'pm_card_visa' }) @Matches(/^pm_[A-Za-z0-9_]+$/) paymentMethodId: string;
}

export class RetryPaymentDto {
  @ApiProperty({ example: 'pm_card_visa' }) @Matches(/^pm_[A-Za-z0-9_]+$/) paymentMethodId: string;
}

export class PaymentIdParamDto {
  @ApiProperty({ example: '665f1c2a8b7e4f0012345678' }) @IsMongoId() id: string;
}
