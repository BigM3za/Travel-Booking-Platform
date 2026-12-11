// Owner: Member 4. Confirmation and payment state changes come from Member 6's payment flow
// (docs/contracts/booking-states.md). FLT-12, FLT-19, FLT-21, FLT-22, FLT-23, FLT-25, FLT-26, FLT-29,
// GEN-11, PAY-02, PAY-04, A-05, A-08, A-09, A-20, A-21, A-35, A-36, A-42.
//
// Everything the booking needs later is embedded and copied at hold time: segments (flight and fare
// snapshot), passengers, prices and policies. A booking must not change when the airline later edits
// prices or policies (FLT-05, "refunds follow the policy that applied to the booking").
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PLATFORM_CURRENCY } from '../../common/constants';
import { BookingStatus, CabinClass, ExpiryReason, PassengerType, TripType } from '../../common/enums';
import {
  Cancellation,
  CancellationSchema,
  CancellationTier,
  CancellationTierSchema,
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from '../../common/schemas';
import { BaggagePolicy, BaggagePolicySchema } from '../../flights/schemas/airline.schema';

export enum SegmentDirection {
  OUTBOUND = 'OUTBOUND',
  RETURN = 'RETURN',
}

/** FLT-12(a): one leg. A round trip has an OUTBOUND and a RETURN segment in one booking. */
@Schema({ _id: false })
export class FlightSegment {
  @Prop({ type: String, required: true, enum: Object.values(SegmentDirection) })
  direction: SegmentDirection;

  @Prop({ type: Types.ObjectId, ref: 'Flight', required: true })
  flightId: Types.ObjectId;

  /** Flight.cabins[]._id the seats were taken from. */
  @Prop({ type: Types.ObjectId, required: true })
  cabinId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(CabinClass) })
  cabinClass: CabinClass;

  @Prop({ type: Types.ObjectId, ref: 'Airline', required: true })
  airlineId: Types.ObjectId;

  // Snapshot for lists, e-ticket and admin views (the flight may change later).
  @Prop({ type: String, required: true })
  flightNumber: string;

  @Prop({ type: String, required: true })
  departureAirport: string;

  @Prop({ type: String, required: true })
  arrivalAirport: string;

  @Prop({ type: Date, required: true })
  departureAt: Date;

  @Prop({ type: Date, required: true })
  arrivalAt: Date;

  /** Agreed EGP fare per adult or child seat at hold time. */
  @Prop({ type: Number, required: true, min: 0 })
  unitFare: number;

  /** Free bags and kg per bag of the cabin, copied for baggage validation and the e-ticket. */
  @Prop({ type: Number, required: true, min: 0 })
  freeBags: number;

  @Prop({ type: Number, required: true, min: 1 })
  maxBagKg: number;
}
export const FlightSegmentSchema = SchemaFactory.createForClass(FlightSegment);

/** FLT-12(b), FLT-19. Seats held = adults + children; infants take no seat. */
@Schema({ _id: false })
export class PassengerCounts {
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  adults: number;

  @Prop({ type: Number, required: true, min: 0, default: 0, validate: Number.isInteger })
  children: number;

  /** No more infants than adults. */
  @Prop({ type: Number, required: true, min: 0, default: 0, validate: Number.isInteger })
  infants: number;
}
export const PassengerCountsSchema = SchemaFactory.createForClass(PassengerCounts);

@Schema({ _id: false })
export class ExtraBag {
  /** Must not exceed the cabin's maxBagKg (FLT-08). */
  @Prop({ type: Number, required: true, min: 0.1 })
  weightKg: number;
}
export const ExtraBagSchema = SchemaFactory.createForClass(ExtraBag);

/** FLT-19: added after the hold (A-20). Type is checked against the date of birth (A-21). */
@Schema({ _id: true })
export class Passenger {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(PassengerType) })
  type: PassengerType;

  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 150 })
  fullName: string;

  @Prop({ type: Date, required: true })
  dateOfBirth: Date;

  /** Passport or ID number. Shown to the airline moderator (FLT-29), never to other users. */
  @Prop({ type: String, required: true, trim: true, minlength: 3, maxlength: 30 })
  documentNumber: string;

  /** Up to the airline's maxExtraBags. */
  @Prop({ type: [ExtraBagSchema], default: [] })
  extraBags: ExtraBag[];
}
export const PassengerSchema = SchemaFactory.createForClass(Passenger);

/** EGP amounts rounded to 2 decimals (A-42). Set by the server, never by the client. */
@Schema({ _id: false })
export class FlightPricing {
  /** Seats x unitFare per segment, plus infants at 10%. */
  @Prop({ type: Number, required: true, min: 0 })
  fareTotal: number;

  /** Extra bags x extraBagPrice (FLT-19). */
  @Prop({ type: Number, required: true, min: 0, default: 0 })
  baggageTotal: number;

  @Prop({ type: Number, required: true, min: 0 })
  total: number;

  /** PAY-04. */
  @Prop({ type: String, required: true, default: PLATFORM_CURRENCY })
  currency: string;
}
export const FlightPricingSchema = SchemaFactory.createForClass(FlightPricing);

/** The airline's policies at hold time (A-35); refunds use these tiers (FLT-26). */
@Schema({ _id: false })
export class FlightPolicySnapshot {
  @Prop({ type: [CancellationTierSchema], default: [] })
  cancellationTiers: CancellationTier[];

  @Prop({ type: BaggagePolicySchema })
  baggagePolicy?: BaggagePolicy;
}
export const FlightPolicySnapshotSchema = SchemaFactory.createForClass(FlightPolicySnapshot);

@Schema({ collection: 'flight_bookings', timestamps: true })
export class FlightBooking {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** GEN-11. Moves only along BOOKING_TRANSITIONS. */
  @Prop({ type: String, required: true, enum: Object.values(BookingStatus), default: BookingStatus.PENDING_PAYMENT })
  status: BookingStatus;

  @Prop({ type: String, required: true, enum: Object.values(TripType) })
  tripType: TripType;

  /** FLT-12(a): 1 segment one-way, 2 round trip (outbound first). */
  @Prop({ type: [FlightSegmentSchema], required: true })
  segments: FlightSegment[];

  @Prop({ type: PassengerCountsSchema, required: true })
  passengerCounts: PassengerCounts;

  /** Seats taken per segment = adults + children. */
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  seatCount: number;

  /** Empty right after the hold; filled by POST /api/flight-bookings (A-20). */
  @Prop({ type: [PassengerSchema], default: [] })
  passengers: Passenger[];

  @Prop({ type: FlightPricingSchema, required: true })
  pricing: FlightPricing;

  @Prop({ type: FlightPolicySnapshotSchema, required: true })
  policySnapshot: FlightPolicySnapshot;

  /** PAY-02: payment is refused while this is missing. */
  @Prop({ type: PolicyAcceptanceSchema })
  policyAcceptance?: PolicyAcceptance;

  /** FLT-22: holdCreatedAt + 10 minutes. Only meaningful while PENDING_PAYMENT. */
  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: String, enum: Object.values(ExpiryReason) })
  expiryReason?: ExpiryReason;

  /** FLT-23: unique booking reference, generated at confirmation (absent before). */
  @Prop({ type: String, uppercase: true })
  reference?: string;

  @Prop({ type: Date })
  confirmedAt?: Date;

  /** A-08: set when the last segment has arrived. */
  @Prop({ type: Date })
  completedAt?: Date;

  @Prop({ type: CancellationSchema })
  cancellation?: Cancellation;

  /** Denormalized from segments for sorting, grouping (A-36) and the jobs (A-08). */
  @Prop({ type: Date, required: true })
  firstDepartureAt: Date;

  @Prop({ type: Date, required: true })
  lastArrivalAt: Date;

  createdAt: Date;
  updatedAt: Date;
}

export type FlightBookingDocument = HydratedDocument<FlightBooking>;
export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);

FlightBookingSchema.pre('validate', function () {
  const c = this.passengerCounts;
  if (c && c.infants > c.adults) {
    this.invalidate('passengerCounts.infants', 'No more infants than adults (FLT-12).');
  }
  if (c && this.seatCount !== c.adults + c.children) {
    this.invalidate('seatCount', 'seatCount must equal adults + children; infants take no seat (FLT-12).');
  }
  const expected = this.tripType === TripType.ROUND_TRIP ? 2 : 1;
  if (this.segments.length !== expected) {
    this.invalidate('segments', `A ${this.tripType} booking has exactly ${expected} segment(s) (FLT-12).`);
  }
});

// Uniqueness (FLT-23): references are unique once they exist (absent while PENDING_PAYMENT).
FlightBookingSchema.index(
  { reference: 1 },
  { unique: true, partialFilterExpression: { reference: { $type: 'string' } } },
);
// FLT-25, A-36: my bookings, grouped by status and date.
FlightBookingSchema.index({ userId: 1, status: 1, firstDepartureAt: -1 });
// Concurrency (FLT-22): the expiry job finds holds past their expiry.
FlightBookingSchema.index(
  { expiresAt: 1 },
  { partialFilterExpression: { status: BookingStatus.PENDING_PAYMENT } },
);
// A-08: the completion job finds Confirmed bookings whose last segment has arrived.
FlightBookingSchema.index({ status: 1, lastArrivalAt: 1 });
// FLT-29, FLT-06, FLT-05: bookings of one flight (moderator view, cancellation, airport lock).
FlightBookingSchema.index({ 'segments.flightId': 1, status: 1 });
// ACC-17: admin bookings view, filtered by provider, status and dates.
FlightBookingSchema.index({ 'segments.airlineId': 1, createdAt: -1 });
FlightBookingSchema.index({ status: 1, createdAt: -1 });
