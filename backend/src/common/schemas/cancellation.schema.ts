// Owner: Member 1 (shared). FLT-06, FLT-26, HTL-21, PAY-03.
// Embedded in FlightBooking and HotelBooking once the booking is CANCELLED.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CancelledBy } from '../enums';

@Schema({ _id: false })
export class Cancellation {
  @Prop({ type: Date, required: true })
  cancelledAt: Date;

  @Prop({ type: String, required: true, enum: Object.values(CancelledBy) })
  cancelledBy: CancelledBy;

  /** Days remaining used for the tier lookup (A-22). Not used for provider cancellations. */
  @Prop({ type: Number, min: 0 })
  daysBefore?: number;

  /** From the tiers copied onto the booking; 100 for provider cancellations (FLT-06). */
  @Prop({ type: Number, required: true, min: 0, max: 100 })
  refundPercent: number;

  /** EGP, rounded to 2 decimals (A-42). */
  @Prop({ type: Number, required: true, min: 0 })
  refundAmount: number;

  /** The Refund record, when refundAmount > 0 (PAY-03). */
  @Prop({ type: Types.ObjectId, ref: 'Refund' })
  refundId?: Types.ObjectId;

  @Prop({ type: String, maxlength: 500 })
  reason?: string;
}

export const CancellationSchema = SchemaFactory.createForClass(Cancellation);
