// Owner: Member 1 (schema and seed). Member 3 serves GET /api/airports from it.
// FLT-02, GEN-06, A-01, A-43. Seeded from Mock Data.xlsx Airports.csv; read-only.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'airports', timestamps: false, versionKey: false })
export class Airport {
  /** Original Airports.iata_code, e.g. "CAI". */
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true, unique: true })
  iataCode: string;

  @Prop({ type: String, required: true })
  name: string;

  /** References City._id. */
  @Prop({ type: String, required: true, ref: 'City' })
  cityId: string;

  /** References Country._id. */
  @Prop({ type: String, required: true, ref: 'Country' })
  countryCode: string;

  /** IANA zone from the official Airports.csv `time_zone` column (A-01), e.g. "Africa/Cairo". Used for every local flight time. */
  @Prop({ type: String, required: true })
  timezone: string;
}

export type AirportDocument = HydratedDocument<Airport>;
export const AirportSchema = SchemaFactory.createForClass(Airport);

// ITN-26: airports in the itinerary's first city.
AirportSchema.index({ cityId: 1 });
