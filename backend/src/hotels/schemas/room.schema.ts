// Owner: Member 5. HTL-03, HTL-04, HTL-05, HTL-06, HTL-15, A-24, A-25.
// Its own collection, referencing the hotel: rooms are individually bookable units that are created,
// edited, deactivated and searched on their own, and reservations point at them by _id.
// Occupancy per night is NOT stored here: see room-night.schema.ts.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/**
 * HTL-04: a period when the room is bookable. Half-open [startDate, endDate): it covers the nights
 * from startDate up to the night before endDate, like a stay's check-in/check-out.
 * A room with no ranges is never bookable (A-24).
 */
@Schema({ _id: true })
export class AvailabilityRange {
  _id: Types.ObjectId;

  /** UTC midnight of the first bookable night. */
  @Prop({ type: Date, required: true })
  startDate: Date;

  /** UTC midnight of the day after the last bookable night. */
  @Prop({ type: Date, required: true })
  endDate: Date;
}
export const AvailabilityRangeSchema = SchemaFactory.createForClass(AvailabilityRange);

@Schema({ collection: 'rooms', timestamps: true })
export class Room {
  @Prop({ type: Types.ObjectId, ref: 'Hotel', required: true })
  hotelId: Types.ObjectId;

  /** Room number or name, unique within the hotel (HTL-03). */
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 50 })
  name: string;

  /** e.g. "Double", "Suite". */
  @Prop({ type: String, required: true, trim: true, maxlength: 50 })
  type: string;

  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  beds: number;

  /** >= 1. Adults and children both count (A-39). */
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  maxOccupancy: number;

  /** USD per night, > 0. Edits never affect existing reservations (HTL-05, A-27). */
  @Prop({ type: Number, required: true, min: 0.01 })
  pricePerNight: number;

  /** HTL-04: non-overlapping bookable ranges. */
  @Prop({ type: [AvailabilityRangeSchema], default: [] })
  availabilityRanges: AvailabilityRange[];

  /** HTL-06: deactivated rooms are excluded from search and can't be booked. */
  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type RoomDocument = HydratedDocument<Room>;
export const RoomSchema = SchemaFactory.createForClass(Room);

// HTL-04: ranges must be valid and must not overlap.
RoomSchema.pre('validate', function () {
  const ranges = [...this.availabilityRanges].sort((a, b) => a.startDate.getTime() - b.startDate.getTime());
  ranges.forEach((r, i) => {
    if (r.endDate <= r.startDate) {
      this.invalidate('availabilityRanges', 'An availability range must end after it starts (HTL-04).');
    }
    if (i > 0 && r.startDate < ranges[i - 1].endDate) {
      this.invalidate('availabilityRanges', 'Availability ranges must not overlap (HTL-04).');
    }
  });
});

// Uniqueness (HTL-03): room name within a hotel.
RoomSchema.index({ hotelId: 1, name: 1 }, { unique: true });
// Search (HTL-11, HTL-15): active rooms of a hotel.
RoomSchema.index({ hotelId: 1, isActive: 1 });
