// Owner: Member 1 (shared). FLT-09, HTL-10, A-22.
// A refund tier. The refund uses the tier with the highest daysBefore that is <= the days remaining;
// if none applies the refund is 0%. Thresholds must be unique within a policy (checked by the owner's DTO).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ _id: false })
export class CancellationTier {
  /** Days before departure (flights) or check-in (hotels). Integer >= 0. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  daysBefore: number;

  /** 0-100. */
  @Prop({ type: Number, required: true, min: 0, max: 100 })
  refundPercent: number;
}

export const CancellationTierSchema = SchemaFactory.createForClass(CancellationTier);
