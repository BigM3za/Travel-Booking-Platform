import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsMongoId, Matches } from 'class-validator';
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

export class HotelCancellationResponseDto {
  @ApiProperty() _id: string;
  @ApiProperty({ enum: ['CANCELLED'] }) status: string;
  @ApiProperty({ type: Object }) cancellation: { daysBefore: number; refundPercent: number; refundAmount: number; refundId?: string };
}
