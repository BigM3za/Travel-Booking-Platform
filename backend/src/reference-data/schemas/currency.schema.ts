// Owner: Member 1. GEN-12, ACC-09, ITN-14, ITN-18, A-07.
// The supported currencies, derived by the seed from the distinct Countries.currency values.
// There is no currency sheet in the official data, so only the code (and its countries) is stored.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'currencies', timestamps: false, versionKey: false })
export class Currency {
  /** ISO 4217 code, e.g. "USD". */
  @Prop({ type: String, required: true })
  _id: string;

  @Prop({ type: String, required: true, unique: true })
  code: string;

  /** Country codes that use it, e.g. ["FR", "DE"] for EUR. */
  @Prop({ type: [String], default: [] })
  countryCodes: string[];
}

export type CurrencyDocument = HydratedDocument<Currency>;
export const CurrencySchema = SchemaFactory.createForClass(Currency);
