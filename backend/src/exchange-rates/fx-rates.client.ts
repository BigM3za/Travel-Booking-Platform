// Owner: Member 1. ITN-18. The only code that talks to FXRatesAPI. Tests replace it with a fake, so no
// test ever calls the real API. The key is sent in the Authorization header: it never appears in a URL
// or a log message.
//   GET {FXRATES_API_BASE_URL}/latest?base=USD&currencies=AED,EGP,EUR,GBP,JPY,SAR
//   -> { success: true, base: "USD", date: "2026-11-03T...", rates: { EGP: 48.5, ... } }

export class FxApiUnavailableError extends Error {}

export interface FxRatesClientOptions {
  baseUrl: string;
  apiKey?: string;
  timeoutMs?: number;
}

export interface FxLatestRates {
  base: string;
  /** "YYYY-MM-DD": the date the provider says the rates are for. */
  rateDate: string;
  rates: Record<string, number>;
}

function rateDateFrom(body: { date?: unknown; timestamp?: unknown }): string {
  if (typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(body.date)) return body.date.slice(0, 10);
  if (typeof body.timestamp === 'number') return new Date(body.timestamp * 1000).toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export class FxRatesClient {
  private readonly timeoutMs: number;

  constructor(private readonly options: FxRatesClientOptions) {
    this.timeoutMs = options.timeoutMs ?? 5000;
  }

  async fetchLatest(base: string, currencies: string[]): Promise<FxLatestRates> {
    const query = new URLSearchParams({ base, currencies: currencies.join(',') });
    const url = `${this.options.baseUrl.replace(/\/+$/, '')}/latest?${query.toString()}`;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (this.options.apiKey) headers.Authorization = `Bearer ${this.options.apiKey}`;

    let response: Response;
    try {
      response = await fetch(url, { headers, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (error) {
      const reason = error instanceof Error && error.name === 'TimeoutError' ? 'timed out' : 'could not be reached';
      throw new FxApiUnavailableError(`FXRatesAPI ${reason}`);
    }
    if (!response.ok) throw new FxApiUnavailableError(`FXRatesAPI answered HTTP ${response.status}`);

    let body: Record<string, unknown>;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new FxApiUnavailableError('FXRatesAPI returned invalid JSON');
    }
    if (body.success === false) {
      const detail = [body.error, body.description, body.message].find((v) => typeof v === 'string');
      throw new FxApiUnavailableError(`FXRatesAPI refused the request${detail ? `: ${String(detail)}` : ''}`);
    }
    const rates = body.rates;
    if (!rates || typeof rates !== 'object') throw new FxApiUnavailableError('FXRatesAPI response has no rates');
    const numeric = Object.fromEntries(
      Object.entries(rates as Record<string, unknown>).filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v > 0),
    ) as Record<string, number>;

    return { base: typeof body.base === 'string' ? body.base : base, rateDate: rateDateFrom(body), rates: numeric };
  }
}
