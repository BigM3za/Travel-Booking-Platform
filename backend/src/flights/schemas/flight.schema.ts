// Owner: Member 3. Member 4 changes the seat counters only through the atomic operations in
// docs/contracts/cabin-inventory.md.
// FLT-02, FLT-03, FLT-04, FLT-05, FLT-06, FLT-11, FLT-17, FLT-22, FLT-30, GEN-06, A-23, A-38.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { CabinClass, FlightStatus } from '../../common/enums';

/**
 * FLT-04: one cabin category of one flight.
 * Embedded in Flight so that a seat hold is ONE atomic findOneAndUpdate on the flight document,
 * with the availability condition and the $inc in the same operation (FLT-22).
 * Invariant: seatsTotal = seatsAvailable + seatsHeld + seatsBooked.
 */
@Schema({ _id: true })
export class Cabin {
  /** Used as :cabinId in PATCH /api/flights/:id/cabins/:cabinId. */
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(CabinClass) })
  cabinClass: CabinClass;

  /** Whole number > 0. FLT-05: can't go below seatsHeld + seatsBooked. */
  @Prop({ type: Number, required: true, min: 1, validate: Number.isInteger })
  seatsTotal: number;

  /** Free to hold now. The hold condition is seatsAvailable >= requested seats. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  seatsAvailable: number;

  /** In PENDING_PAYMENT bookings (released on expiry). */
  @Prop({ type: Number, required: true, min: 0, default: 0, validate: Number.isInteger })
  seatsHeld: number;

  /** In CONFIRMED or COMPLETED bookings. */
  @Prop({ type: Number, required: true, min: 0, default: 0, validate: Number.isInteger })
  seatsBooked: number;

  /** EGP fare per adult or child, > 0. Infants pay 10% (FLT-12). Edits don't touch existing bookings. */
  @Prop({ type: Number, required: true, min: 0.01 })
  price: number;

  /** Free baggage allowance: number of bags per passenger. */
  @Prop({ type: Number, required: true, min: 0, validate: Number.isInteger })
  freeBags: number;

  /** Max kg per bag (also applies to extra bags, FLT-08). */
  @Prop({ type: Number, required: true, min: 1 })
  maxBagKg: number;
}
export const CabinSchema = SchemaFactory.createForClass(Cabin);

@Schema({ collection: 'flights', timestamps: true })
export class Flight {
  @Prop({ type: Types.ObjectId, ref: 'Airline', required: true })
  airlineId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9]{2,8}$/ })
  flightNumber: string;

  /** Airport._id (IATA), only from the seeded list (FLT-02). Locked once the flight has a booking (FLT-05). */
  @Prop({ type: String, ref: 'Airport', required: true })
  departureAirport: string;

  @Prop({ type: String, ref: 'Airport', required: true })
  arrivalAirport: string;

  /** UTC (FLT-03). Entered in the departure airport's local time and converted. */
  @Prop({ type: Date, required: true })
  departureAt: Date;

  /** UTC; must be after departureAt. */
  @Prop({ type: Date, required: true })
  arrivalAt: Date;

  /**
   * "YYYY-MM-DD" local date at the departure airport (A-23). Stored because search filters by the local
   * date (FLT-11) and the duplicate-flight rule uses it (FLT-03). Recomputed whenever departureAt changes.
   */
  @Prop({ type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  departureLocalDate: string;

  @Prop({ type: String, required: true, enum: Object.values(FlightStatus), default: FlightStatus.SCHEDULED })
  status: FlightStatus;

  @Prop({ type: [CabinSchema], default: [] })
  cabins: Cabin[];

  /** FLT-06: set when the moderator cancels. */
  @Prop({ type: Date, default: null })
  cancelledAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type FlightDocument = HydratedDocument<Flight>;
export const FlightSchema = SchemaFactory.createForClass(Flight);

// FLT-03, FLT-04: rules that hold for every save (atomic $inc updates follow the contract instead).
FlightSchema.pre('validate', function () {
  if (this.departureAirport && this.departureAirport === this.arrivalAirport) {
    this.invalidate('arrivalAirport', 'Departure and arrival airports must differ (FLT-03).');
  }
  if (this.departureAt && this.arrivalAt && this.arrivalAt <= this.departureAt) {
    this.invalidate('arrivalAt', 'Arrival must be after departure (FLT-03).');
  }
  const classes = this.cabins.map((c) => c.cabinClass);
  if (new Set(classes).size !== classes.length) {
    this.invalidate('cabins', 'Each cabin class can be used at most once per flight (FLT-04).');
  }
  this.cabins.forEach((c, i) => {
    if (c.seatsAvailable + c.seatsHeld + c.seatsBooked !== c.seatsTotal) {
      this.invalidate(`cabins.${i}.seatsTotal`, 'seatsTotal must equal available + held + booked.');
    }
  });
});

// Search (FLT-11, FLT-30): route + local departure date, Scheduled only.
FlightSchema.index({ departureAirport: 1, arrivalAirport: 1, departureLocalDate: 1, status: 1 });
// Uniqueness (FLT-03, A-23): no duplicate flight number for an airline on the same local date.
FlightSchema.index({ airlineId: 1, flightNumber: 1, departureLocalDate: 1 }, { unique: true });
// FLT-30, A-38: the Departed job finds Scheduled flights whose departure has passed.
FlightSchema.index({ status: 1, departureAt: 1 });
// Moderator's flight list (newest departures first).
FlightSchema.index({ airlineId: 1, departureAt: -1 });
