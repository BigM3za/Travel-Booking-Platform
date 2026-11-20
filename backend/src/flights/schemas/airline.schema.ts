// Owner: Member 3. FLT-01, FLT-08, FLT-09, GEN-08, ACC-15 (isActive, written by Member 2), A-19, A-46.
// The policies are embedded: each airline has exactly one baggage policy and one small list of tiers,
// they are always read with the airline, and bookings copy them at hold time (A-35).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { CancellationTier, CancellationTierSchema, ImageRef, ImageRefSchema } from '../../common/schemas';

/** FLT-08: extra bags. Each extra bag has the same max weight as the cabin's free bags. */
@Schema({ _id: false })
export class BaggagePolicy {
  /** USD per extra bag, > 0. */
  @Prop({ type: Number, required: true, min: 0.01 })
  extraBagPrice: number;

  /** Max extra bags per passenger, integer >= 0. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  maxExtraBags: number;
}
export const BaggagePolicySchema = SchemaFactory.createForClass(BaggagePolicy);

/** FLT-09: refund tiers by days before departure. */
@Schema({ _id: false })
export class AirlineCancellationPolicy {
  @Prop({ type: [CancellationTierSchema], default: [] })
  tiers: CancellationTier[];

  @Prop({ type: Date })
  updatedAt?: Date;
}
export const AirlineCancellationPolicySchema = SchemaFactory.createForClass(AirlineCancellationPolicy);

@Schema({ collection: 'airlines', timestamps: true })
export class Airline {
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 100 })
  name: string;

  /** A-46: 2-3 uppercase letters or digits (IATA style), unique. */
  @Prop({ type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9]{2,3}$/ })
  code: string;

  /** GEN-08: at most 1 logo. */
  @Prop({ type: ImageRefSchema, default: null })
  logo: ImageRef | null;

  /** FLT-08. Missing until the moderator sets it. */
  @Prop({ type: BaggagePolicySchema })
  baggagePolicy?: BaggagePolicy;

  /** FLT-09. No tiers means a 0% refund. */
  @Prop({ type: AirlineCancellationPolicySchema, default: () => ({ tiers: [] }) })
  cancellationPolicy: AirlineCancellationPolicy;

  /** ACC-15, A-19: false hides the airline's flights from search and blocks new bookings. */
  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type AirlineDocument = HydratedDocument<Airline>;
export const AirlineSchema = SchemaFactory.createForClass(Airline);

// FLT-09: each threshold at most once.
AirlineSchema.pre('validate', function () {
  const days = this.cancellationPolicy?.tiers.map((t) => t.daysBefore) ?? [];
  if (new Set(days).size !== days.length) {
    this.invalidate('cancellationPolicy.tiers', 'Each daysBefore threshold must be unique (FLT-09).');
  }
});

// Uniqueness: airline code.
AirlineSchema.index({ code: 1 }, { unique: true });
