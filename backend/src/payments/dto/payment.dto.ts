import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsMongoId, IsNumber, Matches, Max, Min, ValidateIf } from 'class-validator';
import { BookingType, CancelledBy, PaymentStatus, RefundStatus } from '../../common/enums';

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

export class CancelHotelBookingDto {
  @ApiProperty({ description: 'Send false to preview the refund; send true to confirm using the exact preview values.', example: false })
  @IsBoolean()
  confirm: boolean;

  @ApiPropertyOptional({ minimum: 0, example: 100, description: 'Required when confirming; must match the current preview amount.' })
  @ValidateIf((dto: CancelHotelBookingDto) => dto.confirm)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  expectedRefundAmount?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, example: 50, description: 'Required when confirming; must match the current preview percent.' })
  @ValidateIf((dto: CancelHotelBookingDto) => dto.confirm)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  expectedRefundPercent?: number;
}

export class PaymentAttemptResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() stripePaymentIntentId: string;
  @ApiProperty({ enum: PaymentStatus }) status: PaymentStatus;
  @ApiProperty({ example: 100 }) amount: number;
  @ApiProperty({ example: 'USD' }) currency: string;
  @ApiProperty({ example: 1 }) attempt: number;
  @ApiProperty({ required: false }) clientSecret?: string;
}

export class PaymentDetailsResponseDto {
  @ApiProperty() _id: string;
  @ApiProperty({ enum: BookingType }) bookingType: BookingType;
  @ApiProperty() bookingId: string;
  @ApiProperty() userId: string;
  @ApiProperty() amount: number;
  @ApiProperty() currency: string;
  @ApiProperty({ required: false }) stripePaymentIntentId?: string;
  @ApiProperty({ enum: PaymentStatus }) status: PaymentStatus;
  @ApiProperty() attempt: number;
  @ApiProperty({ required: false }) failureMessage?: string;
  @ApiProperty({ required: false }) succeededAt?: Date;
}

export class PoliciesResponseDto {
  @ApiProperty({ enum: BookingType }) bookingType: BookingType;
  @ApiProperty() bookingId: string;
  @ApiProperty({ type: Object }) policies: Record<string, unknown>;
}

export class PolicyAcceptanceResponseDto {
  @ApiProperty({ enum: BookingType }) bookingType: BookingType;
  @ApiProperty() bookingId: string;
  @ApiProperty() acceptedAt: Date;
  @ApiProperty({ type: Object }) policySnapshot: Record<string, unknown>;
}

export class WebhookReceiptResponseDto {
  @ApiProperty() received: boolean;
  @ApiProperty({ required: false }) duplicate?: boolean;
  @ApiProperty({ required: false }) ignored?: boolean;
}

export class RefundResponseDto {
  @ApiProperty() _id: string;
  @ApiProperty() paymentId: string;
  @ApiProperty({ enum: BookingType }) bookingType: BookingType;
  @ApiProperty() bookingId: string;
  @ApiProperty() userId: string;
  @ApiProperty() amount: number;
  @ApiProperty() currency: string;
  @ApiProperty() refundPercent: number;
  @ApiProperty({ enum: CancelledBy }) cancelledBy: CancelledBy;
  @ApiProperty({ required: false }) stripeRefundId?: string;
  @ApiProperty({ enum: RefundStatus }) status: RefundStatus;
  @ApiProperty({ required: false }) failureMessage?: string;
}

export class HotelCancellationQuoteDto {
  @ApiProperty() daysBefore: number;
  @ApiProperty() refundPercent: number;
  @ApiProperty() refundAmount: number;
  @ApiPropertyOptional() refundId?: string;
}

export class HotelCancellationResponseDto {
  @ApiProperty() _id: string;
  @ApiProperty({ enum: ['CONFIRMED', 'CANCELLED'] }) status: string;
  @ApiProperty() confirmationRequired: boolean;
  @ApiProperty() currency: string;
  @ApiProperty({ type: HotelCancellationQuoteDto }) cancellation: HotelCancellationQuoteDto;
}
