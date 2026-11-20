// Owner: Member 5. HTL-01, HTL-02, HTL-09, HTL-10, HTL-11, HTL-12, HTL-23, HTL-24, GEN-08,
// ACC-15 (isActive, written by Member 2), A-19.
// Rooms are a separate collection (see room.schema.ts). Images and policies are embedded: they are
// bounded, owned by the hotel and always shown with it.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { MAX_IMAGES_PER_ENTITY } from '../../common/constants';
import { CancellationTier, CancellationTierSchema, ImageRef, ImageRefSchema } from '../../common/schemas';

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

/** HTL-09, HTL-10: copied onto each reservation at hold time (A-35). */
@Schema({ _id: false })
export class HotelPolicies {
  /** "HH:mm", hotel local time. */
  @Prop({ type: String, required: true, match: TIME_OF_DAY, default: '14:00' })
  checkInTime: string;

  @Prop({ type: String, required: true, match: TIME_OF_DAY, default: '12:00' })
  checkOutTime: string;

  /** Refund tiers by days before check-in, same selection rule as FLT-09. */
  @Prop({ type: [CancellationTierSchema], default: [] })
  cancellationTiers: CancellationTier[];
}
export const HotelPoliciesSchema = SchemaFactory.createForClass(HotelPolicies);

@Schema({ collection: 'hotels', timestamps: true })
export class Hotel {
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 150 })
  name: string;

  @Prop({ type: String, required: true, trim: true, maxlength: 300 })
  address: string;

  /** City._id from the reference data (e.g. "cairo"); its timezone gives the hotel's "today" (A-02). */
  @Prop({ type: String, ref: 'City', required: true })
  cityId: string;

  /** Country._id, kept consistent with the city's country. Allows search by country (HTL-11). */
  @Prop({ type: String, ref: 'Country', required: true })
  countryCode: string;

  @Prop({ type: String, trim: true, maxlength: 5000, default: '' })
  description: string;

  /** GEN-08: at most 5 photos. */
  @Prop({
    type: [ImageRefSchema],
    default: [],
    validate: {
      validator: (v: ImageRef[]) => v.length <= MAX_IMAGES_PER_ENTITY,
      message: 'A hotel has at most 5 photos (GEN-08).',
    },
  })
  images: ImageRef[];

  /** Star class 1-5. */
  @Prop({ type: Number, required: true, min: 1, max: 5, validate: Number.isInteger })
  starClass: number;

  @Prop({ type: [String], default: [] })
  amenities: string[];

  @Prop({ type: HotelPoliciesSchema, default: () => ({}) })
  policies: HotelPolicies;

  /** HTL-23, HTL-24: maintained by the review service; null while unrated (HTL-12 excludes them). */
  @Prop({ type: Number, min: 1, max: 5, default: null })
  ratingAvg: number | null;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  ratingCount: number;

  /** ACC-15, A-19: false hides the hotel from search and blocks new reservations. */
  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type HotelDocument = HydratedDocument<Hotel>;
export const HotelSchema = SchemaFactory.createForClass(Hotel);

// HTL-10: each threshold at most once.
HotelSchema.pre('validate', function () {
  const days = this.policies?.cancellationTiers.map((t) => t.daysBefore) ?? [];
  if (new Set(days).size !== days.length) {
    this.invalidate('policies.cancellationTiers', 'Each daysBefore threshold must be unique (HTL-10).');
  }
});

// Search (HTL-11): by city or by country, active hotels only.
HotelSchema.index({ cityId: 1, isActive: 1 });
HotelSchema.index({ countryCode: 1, isActive: 1 });
// HTL-12: sort or filter by rating.
HotelSchema.index({ ratingAvg: -1 });
