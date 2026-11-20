// Owner: Member 1. ITN-18, A-28. Cache of FXRatesAPI responses, used by ExchangeRatesService (Phase 3).
// One document per base currency per rate date: fetched at most once a day; if the API is down the
// newest cached document is used and its rateDate is shown.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ collection: 'exchange_rates', timestamps: false, versionKey: false })
export class ExchangeRate {
  /** ISO 4217 base currency, e.g. "USD". */
  @Prop({ type: String, required: true })
  base: string;

  /** The rate date reported by the API, "YYYY-MM-DD". */
  @Prop({ type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  rateDate: string;

  /** 1 base = rates[code] units of code, for the supported currencies. */
  @Prop({ type: Map, of: Number, required: true })
  rates: Map<string, number>;

  @Prop({ type: Date, required: true })
  fetchedAt: Date;

  @Prop({ type: String, required: true, default: 'FXRatesAPI' })
  source: string;
}

export type ExchangeRateDocument = HydratedDocument<ExchangeRate>;
export const ExchangeRateSchema = SchemaFactory.createForClass(ExchangeRate);

// Uniqueness: one cache entry per base per day. Also serves "newest rates for this base".
ExchangeRateSchema.index({ base: 1, rateDate: -1 }, { unique: true });
