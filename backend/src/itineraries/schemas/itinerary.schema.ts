// Owner: Member 7. ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-10, ITN-12, ITN-14, ITN-16,
// ITN-18, ITN-20, ITN-21, GEN-08, GEN-10, A-29, A-30, A-31, A-32, A-44, A-47.
//
// The whole plan is ONE document: days, their activities and budget entries, and the transport costs
// are embedded. It is bounded (max 60 days), always loaded and checked for ownership as a whole, and
// add/delete/reorder/clone become single-document writes that are atomic without a transaction.
//
// Day number and date are NOT stored (A-44): day N is days[N-1] and its date is startDate + (N-1) days.
// Reordering is just moving an element of the array, so numbering and dates can never go stale.
// City groups (ITN-09) are runs of consecutive days with the same cityId, also derived on read.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { LIMITS, MAX_IMAGES_PER_ENTITY, SUPPORTED_CURRENCIES } from '../../common/constants';
import { BudgetCategory, Visibility } from '../../common/enums';
import { ImageRef, ImageRefSchema } from '../../common/schemas';

/** An amount in its own currency from the supported list (A-29). Converted only for display (ITN-18). */
@Schema({ _id: false })
export class MoneyAmount {
  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, required: true, enum: SUPPORTED_CURRENCIES })
  currency: string;
}
export const MoneyAmountSchema = SchemaFactory.createForClass(MoneyAmount);

/** ITN-10, ITN-12. Addressed directly by PATCH/DELETE /api/activities/:id. */
@Schema({ _id: true })
export class Activity {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 150 })
  name: string;

  @Prop({ type: String, trim: true, maxlength: 2000, default: '' })
  description: string;

  /** Optional "HH:mm". */
  @Prop({ type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ })
  time?: string;

  /** Optional; counted under ACTIVITIES in the budget (ITN-14). */
  @Prop({ type: MoneyAmountSchema })
  cost?: MoneyAmount;

  /** GEN-08: at most 5. */
  @Prop({
    type: [ImageRefSchema],
    default: [],
    validate: {
      validator: (v: ImageRef[]) => v.length <= MAX_IMAGES_PER_ENTITY,
      message: 'An activity has at most 5 images (GEN-08).',
    },
  })
  images: ImageRef[];
}
export const ActivitySchema = SchemaFactory.createForClass(Activity);

/** ITN-14: a non-negative budget entry of one day. Addressed by PATCH/DELETE /api/budgets/:id. */
@Schema({ _id: true })
export class BudgetEntry {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(BudgetCategory) })
  category: BudgetCategory;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, required: true, enum: SUPPORTED_CURRENCIES })
  currency: string;

  @Prop({ type: String, trim: true, maxlength: 200, default: '' })
  description: string;
}
export const BudgetEntrySchema = SchemaFactory.createForClass(BudgetEntry);

/** ITN-05, ITN-09: one day. Its number and date come from its position (A-44). */
@Schema({ _id: true })
export class ItineraryDay {
  /** :dayId in /api/itineraries/:id/days/:dayId. Stays the same when the day moves. */
  _id: Types.ObjectId;

  /** Required (ITN-09). City._id from the reference data. */
  @Prop({ type: String, ref: 'City', required: true })
  cityId: string;

  @Prop({ type: String, trim: true, maxlength: 2000, default: '' })
  notes: string;

  @Prop({ type: [ActivitySchema], default: [] })
  activities: Activity[];

  @Prop({ type: [BudgetEntrySchema], default: [] })
  budgets: BudgetEntry[];
}
export const ItineraryDaySchema = SchemaFactory.createForClass(ItineraryDay);

/** ITN-16: intercity transport, kept separately from the per-day budget entries. */
@Schema({ _id: true })
export class TransportCost {
  _id: Types.ObjectId;

  /** e.g. "Flight", "Train", "Bus", "Car". */
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 50 })
  mode: string;

  @Prop({ type: String, ref: 'City', required: true })
  fromCityId: string;

  @Prop({ type: String, ref: 'City', required: true })
  toCityId: string;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, required: true, enum: SUPPORTED_CURRENCIES })
  currency: string;

  /** The day it belongs to (ItineraryDay._id). Deleted with that day (A-47). */
  @Prop({ type: SchemaTypes.ObjectId, required: true })
  dayId: Types.ObjectId;
}
export const TransportCostSchema = SchemaFactory.createForClass(TransportCost);

/** ITN-21, A-31: attribution survives even if the original is deleted later. */
@Schema({ _id: false })
export class ClonedFrom {
  @Prop({ type: SchemaTypes.ObjectId, required: true })
  itineraryId: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  @Prop({ type: String, required: true })
  authorName: string;

  @Prop({ type: String, required: true })
  title: string;
}
export const ClonedFromSchema = SchemaFactory.createForClass(ClonedFrom);

@Schema({ collection: 'itineraries', timestamps: true })
export class Itinerary {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  ownerId: Types.ObjectId;

  /** Required, max 100 characters (ITN-01). */
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.itineraryTitleMax })
  title: string;

  /** At least one Country._id from the reference list (ITN-01). */
  @Prop({
    type: [{ type: String, ref: 'Country' }],
    validate: { validator: (v: string[]) => v.length >= 1, message: 'Select at least one country (ITN-01).' },
  })
  countries: string[];

  /** UTC midnight of day 1. */
  @Prop({ type: Date, required: true })
  startDate: Date;

  /** Private by default (ITN-01, ITN-20). */
  @Prop({ type: String, required: true, enum: Object.values(Visibility), default: Visibility.PRIVATE })
  visibility: Visibility;

  /** GEN-10, A-32: hidden itineraries are visible only to their owner and admins. */
  @Prop({ type: Boolean, required: true, default: false })
  isHidden: boolean;

  /** Ordered; at most 60 (ITN-05). */
  @Prop({ type: [ItineraryDaySchema], default: [] })
  days: ItineraryDay[];

  @Prop({ type: [TransportCostSchema], default: [] })
  transportCosts: TransportCost[];

  @Prop({ type: ClonedFromSchema })
  clonedFrom?: ClonedFrom;

  /** Derived from days in the pre-validate hook, for public search filters (ITN-21). */
  @Prop({ type: Number, required: true, default: 0, min: 0 })
  dayCount: number;

  /** Derived: the distinct day cities, for public search by city (ITN-21). */
  @Prop({ type: [String], default: [] })
  cityIds: string[];

  createdAt: Date;
  updatedAt: Date;
}

export type ItineraryDocument = HydratedDocument<Itinerary>;
export const ItinerarySchema = SchemaFactory.createForClass(Itinerary);

// Keeps the derived fields in step with days on every save(). Code that changes days with
// updateOne/findOneAndUpdate must set dayCount and cityIds itself (see docs/data-model.md).
ItinerarySchema.pre('validate', function () {
  if (this.days.length > LIMITS.itineraryMaxDays) {
    this.invalidate('days', 'An itinerary has at most 60 days (ITN-05).');
  }
  this.dayCount = this.days.length;
  this.cityIds = [...new Set(this.days.map((d) => d.cityId))];
  const dayIds = new Set(this.days.map((d) => d._id.toString()));
  this.transportCosts.forEach((t, i) => {
    if (!dayIds.has(t.dayId.toString())) {
      this.invalidate(`transportCosts.${i}.dayId`, 'Transport cost must belong to a day of this itinerary.');
    }
  });
});

// ITN-03: my itineraries, most recently updated first.
ItinerarySchema.index({ ownerId: 1, updatedAt: -1 });
// ITN-21: public search filters (duration, country, city); keyword on title via the text index.
ItinerarySchema.index({ visibility: 1, isHidden: 1, dayCount: 1 });
ItinerarySchema.index({ visibility: 1, countries: 1 });
ItinerarySchema.index({ visibility: 1, cityIds: 1 });
ItinerarySchema.index({ title: 'text' });
// Top-level endpoints address embedded items by their own ID (multikey indexes).
ItinerarySchema.index({ 'days.activities._id': 1 });
ItinerarySchema.index({ 'days.budgets._id': 1 });
ItinerarySchema.index({ 'transportCosts._id': 1 });
// BLG-12: an author's public itineraries.
ItinerarySchema.index({ ownerId: 1, visibility: 1 });
