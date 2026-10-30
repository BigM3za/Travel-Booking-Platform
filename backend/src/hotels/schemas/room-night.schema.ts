// Owner: Member 5 (model and shared availability function). Member 6 inserts and updates HELD and
// BOOKED nights inside the booking transaction. HTL-06, HTL-08, HTL-11, HTL-15, HTL-18, HTL-21, A-45.
// See docs/contracts/room-availability.md.
//
// One document per room per occupied night. The unique index on (roomId, date) is the concurrency
// guard: two reservations (or a reservation and a block) can never both claim the same room-night,
// because the second insert fails with a duplicate-key error and its whole transaction rolls back.
// A free night has no document.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { RoomNightKind } from '../../common/enums';

@Schema({ collection: 'room_nights', timestamps: true })
export class RoomNight {
  @Prop({ type: Types.ObjectId, ref: 'Hotel', required: true })
  hotelId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Room', required: true })
  roomId: Types.ObjectId;

  /** UTC midnight of the night (the night of 2026-12-24 is 2026-12-24T00:00:00Z). */
  @Prop({ type: Date, required: true })
  date: Date;

  @Prop({ type: String, required: true, enum: Object.values(RoomNightKind) })
  kind: RoomNightKind;

  /** HotelBooking._id, for HELD and BOOKED nights. */
  @Prop({ type: Types.ObjectId, ref: 'HotelBooking' })
  bookingId?: Types.ObjectId;

  /** Groups the nights of one blocked range (HTL-06), for BLOCKED nights. */
  @Prop({ type: Types.ObjectId })
  blockId?: Types.ObjectId;

  /** HELD only: the reservation's expiresAt. An expired HELD night no longer counts as taken. */
  @Prop({ type: Date })
  expiresAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export type RoomNightDocument = HydratedDocument<RoomNight>;
export const RoomNightSchema = SchemaFactory.createForClass(RoomNight);

RoomNightSchema.pre('validate', function () {
  if (this.kind === RoomNightKind.BLOCKED ? !this.blockId : !this.bookingId) {
    this.invalidate('kind', 'BLOCKED nights need blockId; HELD and BOOKED nights need bookingId.');
  }
  if (this.kind === RoomNightKind.HELD && !this.expiresAt) {
    this.invalidate('expiresAt', 'HELD nights need expiresAt (HTL-18).');
  }
});

// Concurrency (HTL-18, A-45): at most one claim per room per night.
RoomNightSchema.index({ roomId: 1, date: 1 }, { unique: true });
// Search and the room status view (HTL-08, HTL-11): all claims of a hotel in a date range.
RoomNightSchema.index({ hotelId: 1, date: 1 });
// Confirm, release and cancel all nights of one reservation; remove one blocked range.
RoomNightSchema.index({ bookingId: 1 }, { partialFilterExpression: { bookingId: { $exists: true } } });
RoomNightSchema.index({ blockId: 1 }, { partialFilterExpression: { blockId: { $exists: true } } });
// The expiry job: HELD nights past their expiry.
RoomNightSchema.index({ expiresAt: 1 }, { partialFilterExpression: { kind: RoomNightKind.HELD } });
