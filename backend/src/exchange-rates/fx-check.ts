// Owner: Member 1. `npm run fx:check`: ONE manual call to the real FXRatesAPI, run by the Team Leader to
// confirm the key and the response format. It reads backend/.env, never prints the key, and writes
// nothing to the database. Tests never call the real API.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { SUPPORTED_CURRENCIES } from '../common/constants';
import { RATES_BASE } from './exchange-rates.service';
import { FxRatesClient } from './fx-rates.client';

async function main(): Promise<void> {
  // dist/exchange-rates/fx-check.js -> backend/.env
  const envFile = resolve(__dirname, '..', '..', '.env');
  if (existsSync(envFile)) loadEnvFile(envFile);

  const apiKey = process.env.FXRATES_API_KEY?.trim();
  const baseUrl = process.env.FXRATES_API_BASE_URL?.trim() || 'https://api.fxratesapi.com';
  console.log(`FXRatesAPI check: ${baseUrl}/latest, key ${apiKey ? 'present' : 'MISSING'}`);
  if (!apiKey) {
    console.error('Set FXRATES_API_KEY in backend/.env first.');
    process.exit(1);
  }

  const wanted = SUPPORTED_CURRENCIES.filter((c) => c !== RATES_BASE);
  const latest = await new FxRatesClient({ baseUrl, apiKey, timeoutMs: 10000 }).fetchLatest(RATES_BASE, wanted);
  console.log(`base ${latest.base}, rate date ${latest.rateDate}`);
  for (const code of wanted) {
    console.log(`  1 ${RATES_BASE} = ${latest.rates[code] ?? 'MISSING'} ${code}`);
  }
  const missing = wanted.filter((code) => latest.rates[code] === undefined);
  if (missing.length > 0) {
    console.error(`Missing rates for ${missing.join(', ')}`);
    process.exit(1);
  }
  console.log('OK: the key works and the response format matches FxRatesClient.');
}

main().catch((error: unknown) => {
  console.error(`FXRatesAPI check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
