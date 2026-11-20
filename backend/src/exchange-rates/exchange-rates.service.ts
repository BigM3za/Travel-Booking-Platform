// Owner: Member 1. ITN-18, A-07, A-28 (confirmed), A-54. Currency conversion for itinerary budgets.
//
// Rates are fetched from FXRatesAPI at most once per UTC day (base USD, the 7 supported currencies) and
// cached in the exchange_rates collection. If the API is down, the newest cached rates are used and
// flagged stale with their date. Errors: 400 UNSUPPORTED_CURRENCY, 422 EXCHANGE_RATE_MISSING,
// 503 EXCHANGE_RATES_UNAVAILABLE (API down and nothing cached yet).
//
//   const summary = await this.exchangeRates.convertMany(
//     [{ amount: 120, currency: 'EUR' }, { amount: 900, currency: 'EGP' }],
//     user.preferredCurrency,
//   );
//   // -> { currency: 'USD', total: 148.8, items: [...], rateDate: '2026-11-03', stale: false }
import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../common/constants';
import { roundMoney } from '../common/money';
import { FxRatesClient } from './fx-rates.client';
import { ExchangeRate } from './schemas/exchange-rate.schema';

/** All cached rates are relative to this currency; other pairs are cross rates through it. */
export const RATES_BASE = 'USD';

export interface RatesSnapshot {
  base: string;
  rateDate: string;
  rates: Record<string, number>;
  fetchedAt: Date;
  /** true when the API was unavailable and older cached rates are being used (A-28). */
  stale: boolean;
}

export interface MoneyAmount {
  amount: number;
  currency: string;
}

export interface ConvertedAmount extends MoneyAmount {
  originalAmount: number;
  originalCurrency: string;
  rate: number;
}

export interface ConversionResult {
  items: ConvertedAmount[];
  total: number;
  currency: string;
  /** The date of the rates used; null when nothing needed converting. */
  rateDate: string | null;
  stale: boolean;
}

const utcDay = (date: Date) => date.toISOString().slice(0, 10);

@Injectable()
export class ExchangeRatesService {
  private readonly logger = new Logger(ExchangeRatesService.name);
  private inFlight?: Promise<RatesSnapshot>;

  constructor(
    @InjectModel(ExchangeRate.name) private readonly rateModel: Model<ExchangeRate>,
    private readonly client: FxRatesClient,
  ) {}

  /** 400 UNSUPPORTED_CURRENCY unless the code is one of the supported currencies (A-07). */
  assertSupportedCurrency(code: string, field = 'currency'): void {
    if (!(SUPPORTED_CURRENCIES as readonly string[]).includes(code)) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_CURRENCY',
        message: `Unsupported currency "${code}". Supported: ${SUPPORTED_CURRENCIES.join(', ')}`,
        details: [{ field, messages: [`must be one of ${SUPPORTED_CURRENCIES.join(', ')}`] }],
      });
    }
  }

  /** Today's rates: from the cache if already fetched today (UTC), otherwise fetched once and cached. */
  async getRates(now: Date = new Date()): Promise<RatesSnapshot> {
    const cached = await this.newestCached();
    if (cached && utcDay(cached.fetchedAt) === utcDay(now)) return cached;
    // Concurrent requests share one API call.
    this.inFlight ??= this.refresh(cached, now).finally(() => (this.inFlight = undefined));
    return this.inFlight;
  }

  async convert(amount: number, from: string, to: string, now?: Date): Promise<ConversionResult> {
    return this.convertMany([{ amount, currency: from }], to, now);
  }

  /** Converts every amount to `to` and adds them up (Member 7's budget summary, ITN-14, ITN-18). */
  async convertMany(amounts: MoneyAmount[], to: string, now?: Date): Promise<ConversionResult> {
    this.assertSupportedCurrency(to, 'currency');
    amounts.forEach((a, i) => {
      this.assertSupportedCurrency(a.currency, `items.${i}.currency`);
      if (!Number.isFinite(a.amount)) {
        throw new BadRequestException({ code: 'INVALID_AMOUNT', message: `Amount at position ${i} is not a number` });
      }
    });

    const needsRates = amounts.some((a) => a.currency !== to);
    const snapshot = needsRates ? await this.getRates(now) : null;
    const items = amounts.map((a) => {
      const rate = a.currency === to ? 1 : this.rate(snapshot!, a.currency, to);
      return { originalAmount: a.amount, originalCurrency: a.currency, amount: roundMoney(a.amount * rate), currency: to, rate };
    });
    return {
      items,
      total: roundMoney(items.reduce((sum, i) => sum + i.amount, 0)),
      currency: to,
      rateDate: snapshot?.rateDate ?? null,
      stale: snapshot?.stale ?? false,
    };
  }

  private rate(snapshot: RatesSnapshot, from: string, to: string): number {
    const perBase = (code: string) => (code === snapshot.base ? 1 : snapshot.rates[code]);
    const fromRate = perBase(from);
    const toRate = perBase(to);
    if (!fromRate || !toRate) {
      throw new UnprocessableEntityException({
        code: 'EXCHANGE_RATE_MISSING',
        message: `No exchange rate available for ${from} to ${to} (rates of ${snapshot.rateDate})`,
      });
    }
    return Number((toRate / fromRate).toFixed(8));
  }

  private async newestCached(): Promise<RatesSnapshot | null> {
    const doc = await this.rateModel.findOne({ base: RATES_BASE }).sort({ rateDate: -1, fetchedAt: -1 }).lean<ExchangeRate>();
    if (!doc) return null;
    const rates = doc.rates instanceof Map ? Object.fromEntries(doc.rates) : (doc.rates as unknown as Record<string, number>);
    return { base: doc.base, rateDate: doc.rateDate, rates, fetchedAt: doc.fetchedAt, stale: false };
  }

  private async refresh(cached: RatesSnapshot | null, now: Date): Promise<RatesSnapshot> {
    try {
      const latest = await this.client.fetchLatest(
        RATES_BASE,
        SUPPORTED_CURRENCIES.filter((c) => c !== RATES_BASE),
      );
      await this.rateModel.updateOne(
        { base: RATES_BASE, rateDate: latest.rateDate },
        { $set: { rates: latest.rates, fetchedAt: now, source: 'FXRatesAPI' } },
        { upsert: true },
      );
      return { base: RATES_BASE, rateDate: latest.rateDate, rates: latest.rates, fetchedAt: now, stale: false };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (cached) {
        this.logger.warn(`${reason}; using cached rates of ${cached.rateDate}`);
        return { ...cached, stale: true };
      }
      this.logger.error(`${reason}; no cached rates yet`);
      throw new ServiceUnavailableException({
        code: 'EXCHANGE_RATES_UNAVAILABLE',
        message: 'Exchange rates are unavailable right now and none are cached yet. Try again later.',
      });
    }
  }
}
