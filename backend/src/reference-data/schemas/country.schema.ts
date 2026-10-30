// Owner: Member 1. GEN-12, ITN-01, A-43. Seeded from Mock Data.xlsx Countries.csv; read-only.
// The original code (e.g. "EG") is the _id and is also kept as `code`, so graders' IDs work unchanged.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'countries', timestamps: false, versionKey: false })
export class Country {
  /** Original Countries.code, e.g. "EG". */
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true, unique: true })
  code: string;

  @Prop({ type: String, required: true })
  name: string;

  /** ISO 4217 code, e.g. "EGP" (A-07). */
  @Prop({ type: String, required: true })
  currency: string;
}

export type CountryDocument = HydratedDocument<Country>;
export const CountrySchema = SchemaFactory.createForClass(Country);
