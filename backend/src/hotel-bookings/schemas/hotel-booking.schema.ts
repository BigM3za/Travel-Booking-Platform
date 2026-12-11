// Owner: Member 6. HTL-16, HTL-17, HTL-18, HTL-20, HTL-21, HTL-22, HTL-23 (Completed), GEN-11,
// PAY-02, PAY-04, A-05, A-08, A-35, A-36, A-39, A-42.
// One reservation = one or more rooms of one hotel for the same dates, held, paid and cancelled as a
// whole. The rooms, prices and policies are copied at hold time so later edits by the hotel don't
// change the reservation. The nights themselves are claimed in room_nights (A-45).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PLATFORM_CURRENCY } from '../../common/constants';
import { BookingStatus, ExpiryReason } from '../../common/enums';
import {
  Cancellation,
  CancellationSchema,
  CancellationTier,
  CancellationTierSchema,
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from '../../common/schemas';

/** HTL-16: one room of the reservation with its guests and the price at booking time. */
@Schema({ _id: false })
export class ReservedRoom {
  @Prop({ type: Types.ObjectId, ref: 'Room', required: true })
  roomId: Types.ObjectId;

  // Snapshot of the room at hold time.
  @Prop({ type: String, required: true })
  roomName: string;

  @Prop({ type: String, required: true })
  roomType: string;

  @Prop({ type: Number, required: true, min: 1 })
  maxOccupancy: number;

  /** EGP per night at hold time. */
  @Prop({ type: Number, required: true, min: 0 })
  pricePerNight: number;

  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  adults: number;

  /** One entry per child, each age 0-17 (HTL-16). */
  @Prop({ type: [{ type: Number, min: 0, max: 17, validate: Number.isInteger }], default: [] })
  childrenAges: number[];

  /** nights x pricePerNight. */
  @Prop({ type: Number, required: true, min: 0 })
  subtotal: number;
}
export const ReservedRoomSchema = SchemaFactory.createForClass(ReservedRoom);

/** The hotel's policies at hold time (A-35); refunds use these tiers (HTL-21). */
@Schema({ _id: false })
export class HotelPolicySnapshot {
  @Prop({ type: [CancellationTierSchema], default: [] })
  cancellationTiers: CancellationTier[];

  @Prop({ type: String, required: true })
  checkInTime: string;

  @Prop({ type: String, required: true })
  checkOutTime: string;
}
export const HotelPolicySnapshotSchema = SchemaFactory.createForClass(HotelPolicySnapshot);

@Schema({ collection: 'hotel_bookings', timestamps: true })
export class HotelBooking {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Hotel', required: true })
  hotelId: Types.ObjectId;

  /** Snapshot for lists and admin views. */
  @Prop({ type: String, required: true })
  hotelName: string;

  @Prop({ type: String, required: true })
  cityId: string;

  /** GEN-11. Moves only along BOOKING_TRANSITIONS. */
  @Prop({ type: String, required: true, enum: Object.values(BookingStatus), default: BookingStatus.PENDING_PAYMENT })
  status: BookingStatus;

  /** Calendar dates as UTC midnight. checkOut > checkIn; checkIn not in the past (hotel city time, A-02). */
  @Prop({ type: Date, required: true })
  checkIn: Date;

  @Prop({ type: Date, required: true })
  checkOut: Date;

  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  nights: number;

  @Prop({ type: [ReservedRoomSchema], required: true })
  rooms: ReservedRoom[];

  /** Sum of the room subtotals, EGP rounded to 2 decimals (A-42). Set by the server. */
  @Prop({ type: Number, required: true, min: 0 })
  total: number;

  /** PAY-04. */
  @Prop({ type: String, required: true, default: PLATFORM_CURRENCY })
  currency: string;

  @Prop({ type: HotelPolicySnapshotSchema, required: true })
  policySnapshot: HotelPolicySnapshot;

  /** PAY-02: payment is refused while this is missing. */
  @Prop({ type: PolicyAcceptanceSchema })
  policyAcceptance?: PolicyAcceptance;

  /** HTL-18: holdCreatedAt + 10 minutes. Only meaningful while PENDING_PAYMENT. */
  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: String, enum: Object.values(ExpiryReason) })
  expiryReason?: ExpiryReason;

  /** HTL-17: unique reference generated at confirmation. */
  @Prop({ type: String, uppercase: true })
  reference?: string;

  @Prop({ type: Date })
  confirmedAt?: Date;

  /** HTL-23, A-08: set once the check-out date has passed. Unlocks the review. */
  @Prop({ type: Date })
  completedAt?: Date;

  @Prop({ type: CancellationSchema })
  cancellation?: Cancellation;

  createdAt: Date;
  updatedAt: Date;
}

export type HotelBookingDocument = HydratedDocument<HotelBooking>;
export const HotelBookingSchema = SchemaFactory.createForClass(HotelBooking);

HotelBookingSchema.pre('validate', function () {
  if (this.checkIn && this.checkOut && this.checkOut <= this.checkIn) {
    this.invalidate('checkOut', 'Check-out must be after check-in (HTL-11, HTL-18).');
  }
  if (this.rooms.length === 0) {
    this.invalidate('rooms', 'A reservation has at least one room (HTL-16).');
  }
  const roomIds = this.rooms.map((r) => r.roomId.toString());
  if (new Set(roomIds).size !== roomIds.length) {
    this.invalidate('rooms', 'Each room can appear only once in a reservation.');
  }
  if (this.rooms.reduce((sum, r) => sum + r.adults, 0) < 1) {
    this.invalidate('rooms', 'A reservation needs at least one adult (HTL-16).');
  }
  this.rooms.forEach((r, i) => {
    if (r.adults + r.childrenAges.length > r.maxOccupancy) {
      this.invalidate(`rooms.${i}`, "A room's guests can't exceed its maximum occupancy (HTL-16).");
    }
  });
});

// Uniqueness (HTL-17): references are unique once they exist.
HotelBookingSchema.index(
  { reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: 'string' } } },
);
// HTL-20, A-36: my reservations.
HotelBookingSchema.index({ userId: 1, status: 1, checkIn: -1 });
// HTL-22: the moderator's reservations view; ACC-17 admin view by provider.
HotelBookingSchema.index({ hotelId: 1, status: 1, checkIn: 1 });
// Concurrency (HTL-18): the expiry job finds holds past their expiry.
HotelBookingSchema.index(
  { expiresAt: 1 },
  { partialFilterExpression: { status: BookingStatus.PENDING_PAYMENT } },
);
// A-08: the completion job finds Confirmed reservations whose check-out has passed.
HotelBookingSchema.index({ status: 1, checkOut: 1 });
// HTL-06, A-25: has this room ever been reserved?
HotelBookingSchema.index({ 'rooms.roomId': 1 });
// ACC-17: admin view by status and date.
HotelBookingSchema.index({ status: 1, createdAt: -1 });
