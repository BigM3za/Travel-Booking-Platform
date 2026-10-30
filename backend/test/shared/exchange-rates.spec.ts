// ITN-18, A-28: ExchangeRatesService with a FAKE FXRatesAPI client. No test ever calls the real API.
import { Model } from 'mongoose';
import { ExchangeRatesService } from '../../src/exchange-rates/exchange-rates.service';
import { FxApiUnavailableError, FxLatestRates, FxRatesClient } from '../../src/exchange-rates/fx-rates.client';
import { ExchangeRate, ExchangeRateSchema } from '../../src/exchange-rates/schemas/exchange-rate.schema';
import { InMemoryMongo, startInMemoryMongo } from '../utils/in-memory-mongo';

const RATES = { AED: 3.6725, EGP: 48.5, EUR: 0.92, GBP: 0.79, JPY: 151.2, SAR: 3.75 };
const DAY1 = new Date('2026-11-03T08:00:00Z');
const DAY1_LATER = new Date('2026-11-03T22:00:00Z');
const DAY2 = new Date('2026-11-04T08:00:00Z');

class FakeFxClient {
  calls = 0;
  failWith: Error | null = null;
  response: FxLatestRates = { base: 'USD', rateDate: '2026-11-03', rates: { ...RATES } };
  async fetchLatest(): Promise<FxLatestRates> {
    this.calls++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (this.failWith) throw this.failWith;
    return { ...this.response, rates: { ...this.response.rates } };
  }
}

describe('ExchangeRatesService (ITN-18, A-28)', () => {
  let mongo: InMemoryMongo;
  let model: Model<ExchangeRate>;
  let client: FakeFxClient;
  let service: ExchangeRatesService;

  beforeAll(async () => {
    mongo = await startInMemoryMongo();
    model = mongo.connection.model(ExchangeRate.name, ExchangeRateSchema) as unknown as Model<ExchangeRate>;
    await model.createIndexes();
  });

  afterAll(async () => {
    await mongo?.stop();
  });

  beforeEach(async () => {
    await model.deleteMany({});
    client = new FakeFxClient();
    service = new ExchangeRatesService(model, client as unknown as FxRatesClient);
  });

  it('fetches once, caches in the database, and reuses the cache for the rest of the UTC day', async () => {
    const first = await service.getRates(DAY1);
    expect(first).toMatchObject({ base: 'USD', rateDate: '2026-11-03', stale: false });
    expect(await model.countDocuments()).toBe(1);

    await service.getRates(DAY1_LATER);
    expect(client.calls).toBe(1);

    client.response = { base: 'USD', rateDate: '2026-11-04', rates: { ...RATES, EUR: 0.93 } };
    const next = await service.getRates(DAY2);
    expect(client.calls).toBe(2);
    expect(next).toMatchObject({ rateDate: '2026-11-04', stale: false });
    expect(await model.countDocuments()).toBe(2);
  });

  it('makes a single API call when many conversions start at once', async () => {
    await Promise.all(Array.from({ length: 10 }, () => service.convert(100, 'EUR', 'USD', DAY1)));
    expect(client.calls).toBe(1);
  });

  it('converts through USD cross rates and rounds to cents', async () => {
    const usd = await service.convert(100, 'USD', 'EGP', DAY1);
    expect(usd).toMatchObject({ total: 4850, currency: 'EGP', rateDate: '2026-11-03', stale: false });

    const eurToEgp = await service.convert(10, 'EUR', 'EGP', DAY1);
    expect(eurToEgp.items[0].rate).toBeCloseTo(48.5 / 0.92, 6);
    expect(eurToEgp.total).toBe(527.17);

    const summary = await service.convertMany(
      [
        { amount: 120, currency: 'EUR' },
        { amount: 900, currency: 'EGP' },
        { amount: 50, currency: 'USD' },
      ],
      'USD',
      DAY1,
    );
    expect(summary.items.map((i) => i.amount)).toEqual([130.43, 18.56, 50]);
    expect(summary.total).toBe(198.99);
  });

  it('needs no rates (and no API) when everything is already in the target currency', async () => {
    client.failWith = new FxApiUnavailableError('FXRatesAPI could not be reached');
    const result = await service.convertMany([{ amount: 10, currency: 'JPY' }], 'JPY', DAY1);
    expect(result).toMatchObject({ total: 10, rateDate: null, stale: false });
    expect(client.calls).toBe(0);
  });

  it('falls back to the newest cached rates, flagged stale with their date, when the API is down (A-28)', async () => {
    await service.getRates(DAY1);
    client.failWith = new FxApiUnavailableError('FXRatesAPI answered HTTP 500');
    const result = await service.convert(100, 'USD', 'EUR', DAY2);
    expect(result).toMatchObject({ total: 92, rateDate: '2026-11-03', stale: true });
  });

  it('answers 503 when the API is down and nothing is cached yet', async () => {
    client.failWith = new FxApiUnavailableError('FXRatesAPI timed out');
    await expect(service.convert(100, 'USD', 'EUR', DAY1)).rejects.toMatchObject({
      status: 503,
      response: { code: 'EXCHANGE_RATES_UNAVAILABLE' },
    });
  });

  it('answers 400 for an unsupported or invalid currency code', async () => {
    await expect(service.convert(10, 'XYZ', 'USD', DAY1)).rejects.toMatchObject({ status: 400, response: { code: 'UNSUPPORTED_CURRENCY' } });
    await expect(service.convert(10, 'USD', 'usd', DAY1)).rejects.toMatchObject({ status: 400, response: { code: 'UNSUPPORTED_CURRENCY' } });
    expect(client.calls).toBe(0);
  });

  it('answers 422 when a needed rate is missing from the provider data', async () => {
    client.response = { base: 'USD', rateDate: '2026-11-03', rates: { EUR: 0.92 } };
    await expect(service.convert(10, 'USD', 'JPY', DAY1)).rejects.toMatchObject({
      status: 422,
      response: { code: 'EXCHANGE_RATE_MISSING' },
    });
  });
});

describe('FxRatesClient (stubbed fetch)', () => {
  const client = new FxRatesClient({ baseUrl: 'https://fx.example/', apiKey: 'test-key', timeoutMs: 50 });
  let fetchSpy: jest.SpyInstance;

  afterEach(() => fetchSpy.mockRestore());

  const respond = (body: unknown, status = 200) =>
    (fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
    ));

  it('sends the key as a Bearer header (never in the URL) and parses the response', async () => {
    respond({ success: true, base: 'USD', date: '2026-11-03T12:00:00.000Z', rates: { EUR: 0.92, EGP: 48.5, BAD: 'x' } });
    const result = await client.fetchLatest('USD', ['EUR', 'EGP']);
    expect(result).toEqual({ base: 'USD', rateDate: '2026-11-03', rates: { EUR: 0.92, EGP: 48.5 } });

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://fx.example/latest?base=USD&currencies=EUR%2CEGP');
    expect(url).not.toContain('test-key');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
  });

  it('treats success:false, HTTP errors and bad JSON as "unavailable"', async () => {
    respond({ success: false, description: 'Invalid API key' });
    await expect(client.fetchLatest('USD', ['EUR'])).rejects.toThrow(new FxApiUnavailableError('FXRatesAPI refused the request: Invalid API key'));
    fetchSpy.mockRestore();

    respond({ message: 'oops' }, 500);
    await expect(client.fetchLatest('USD', ['EUR'])).rejects.toThrow('FXRatesAPI answered HTTP 500');
    fetchSpy.mockRestore();

    fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('<html>', { status: 200 }));
    await expect(client.fetchLatest('USD', ['EUR'])).rejects.toThrow('FXRatesAPI returned invalid JSON');
  });

  it('treats a timeout or network error as "unavailable"', async () => {
    const timeout = Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });
    fetchSpy = jest.spyOn(global, 'fetch').mockRejectedValue(timeout);
    await expect(client.fetchLatest('USD', ['EUR'])).rejects.toThrow('FXRatesAPI timed out');
    fetchSpy.mockRejectedValue(new TypeError('fetch failed'));
    await expect(client.fetchLatest('USD', ['EUR'])).rejects.toThrow('FXRatesAPI could not be reached');
  });
});
