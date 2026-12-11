// Owner: Member 6. PAY-01, PAY-04, A-42.
// One document per payment attempt (a retry creates a new one). Its own collection, referencing the
// booking: a booking can have several attempts, and the webhook finds the attempt by the Stripe ID.
// Never stores card data: only the Stripe ID, amount, currency and status (PAY-01).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PLATFORM_CURRENCY } from '../../common/constants';
import { BookingType, PaymentStatus } from '../../common/enums';

@Schema({ collection: 'payments', timestamps: true })
export class Payment {
  @Prop({ type: String, required: true, enum: Object.values(BookingType) })
  bookingType: BookingType;

  /** FlightBooking._id or HotelBooking._id, depending on bookingType. */
  @Prop({ type: Types.ObjectId, required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** EGP, taken from the booking by the server, never from the client. */
  @Prop({ type: Number, required: true, min: 0.5 })
  amount: number;

  @Prop({ type: String, required: true, default: PLATFORM_CURRENCY })
  currency: string;

  /** Stripe PaymentIntent ID (pi_...). */
  @Prop({ type: String })
  stripePaymentIntentId?: string;

  /** Prevents more than one chargeable attempt for a booking at a time. */
  @Prop({ type: Boolean, required: true, default: false })
  activeAttempt: boolean;

  @Prop({ type: String, required: true, enum: Object.values(PaymentStatus), default: PaymentStatus.PENDING })
  status: PaymentStatus;

  /** 1 for the first attempt, then 2, 3, ... (POST /api/payments/:id/retry). */
  @Prop({ type: Number, required: true, min: 1, default: 1, validate: Number.isInteger })
  attempt: number;

  /** Stripe's decline or error message, shown to the user. */
  @Prop({ type: String, maxlength: 500 })
  failureMessage?: string;

  @Prop({ type: Date })
  succeededAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export type PaymentDocument = HydratedDocument<Payment>;
export const PaymentSchema = SchemaFactory.createForClass(Payment);

// Uniqueness and webhook lookup: one record per PaymentIntent.
PaymentSchema.index({ stripePaymentIntentId: 1 }, { unique: true, partialFilterExpression: { stripePaymentIntentId: { $type: 'string' } } });
// A single in-flight PaymentIntent per booking. Failed attempts release this slot for retry.
PaymentSchema.index({ bookingType: 1, bookingId: 1 }, { unique: true, partialFilterExpression: { activeAttempt: true } });
// The attempts of one booking, newest first.
PaymentSchema.index({ bookingType: 1, bookingId: 1, createdAt: -1 });
PaymentSchema.index({ userId: 1, createdAt: -1 });
