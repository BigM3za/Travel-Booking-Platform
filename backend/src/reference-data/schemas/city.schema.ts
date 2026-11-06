// Owner: Member 1. GEN-12, ITN-05, HTL-01, A-02, A-43. Seeded from Mock Data.xlsx Cities.csv; read-only.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'cities', timestamps: false, versionKey: false })
export class City {
  /** Original Cities.city_id, e.g. "cairo". */
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true, unique: true })
  cityId: string;

  @Prop({ type: String, required: true })
  name: string;

  /** References Country._id. */
  @Prop({ type: String, required: true, ref: 'Country' })
  countryCode: string;

  /** IANA zone of the city's airport, set by the seed (A-02): the hotel's local "today". */
  @Prop({ type: String, required: true })
  timezone: string;
}

export type CityDocument = HydratedDocument<City>;
export const CitySchema = SchemaFactory.createForClass(City);

// GET /api/cities?countryCode=
CitySchema.index({ countryCode: 1, name: 1 });
