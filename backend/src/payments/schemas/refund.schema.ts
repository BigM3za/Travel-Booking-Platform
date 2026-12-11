// Owner: Member 6. PAY-03, FLT-06, FLT-26, HTL-21, A-22, A-42.
// Created for every cancellation with a positive refund amount, sent through the Stripe Refunds API.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PLATFORM_CURRENCY } from '../../common/constants';
import { BookingType, CancelledBy, RefundStatus } from '../../common/enums';

@Schema({ collection: 'refunds', timestamps: true })
export class Refund {
  /** The succeeded Payment being refunded. */
  @Prop({ type: Types.ObjectId, ref: 'Payment', required: true })
  paymentId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(BookingType) })
  bookingType: BookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** EGP rounded to 2 decimals, > 0. */
  @Prop({ type: Number, required: true, min: 0.01 })
  amount: number;

  @Prop({ type: String, required: true, default: PLATFORM_CURRENCY })
  currency: string;

  /** From the copied tiers, or 100 for provider cancellations (FLT-06). */
  @Prop({ type: Number, required: true, min: 0, max: 100 })
  refundPercent: number;

  @Prop({ type: String, required: true, enum: Object.values(CancelledBy) })
  cancelledBy: CancelledBy;

  /** Stripe Refund ID (re_...), once Stripe has accepted the request. */
  @Prop({ type: String })
  stripeRefundId?: string;

  /** PAY-03: shown on the booking details. */
  @Prop({ type: String, required: true, enum: Object.values(RefundStatus), default: RefundStatus.PENDING })
  status: RefundStatus;

  @Prop({ type: String, maxlength: 500 })
  failureMessage?: string;

  createdAt: Date;
  updatedAt: Date;
}

export type RefundDocument = HydratedDocument<Refund>;
export const RefundSchema = SchemaFactory.createForClass(Refund);

// Uniqueness and webhook lookup: one record per Stripe refund (absent until Stripe accepts it).
RefundSchema.index(
  { stripeRefundId: 1 },
  { unique: true, partialFilterExpression: { stripeRefundId: { $type: 'string' } } },
);
RefundSchema.index({ bookingType: 1, bookingId: 1 });
RefundSchema.index({ userId: 1, createdAt: -1 });
