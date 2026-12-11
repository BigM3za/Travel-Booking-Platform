// Owner: Member 1. Starts the backend on the EVALUATION database (npm run start:eval), without editing .env:
// MONGODB_DB_NAME and UPLOAD_DIR are taken from EVAL_MONGODB_DB_NAME and EVAL_UPLOAD_DIR for this process only.
// Anything set in the terminal still wins over backend/.env, for example the FX failure demo (FXF):
//   $env:FXRATES_API_BASE_URL='http://127.0.0.1:9'; npm run start:eval
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { describeTarget } from '../seed/seed-guard';
import { EVAL_DB_SUFFIX } from './seed-list';

const envFile = resolve(__dirname, '..', '..', '.env');
if (existsSync(envFile)) loadEnvFile(envFile);

const dbName = process.env.EVAL_MONGODB_DB_NAME?.trim();
if (!dbName || !dbName.endsWith(EVAL_DB_SUFFIX) || dbName === process.env.MONGODB_DB_NAME?.trim()) {
  console.error(`Refusing to start: EVAL_MONGODB_DB_NAME must be set, end with "${EVAL_DB_SUFFIX}" and differ from MONGODB_DB_NAME.`);
  process.exit(1);
}
process.env.MONGODB_DB_NAME = dbName;
process.env.UPLOAD_DIR = process.env.EVAL_UPLOAD_DIR?.trim() || 'uploads-eval';
console.log(`Evaluation backend: ${describeTarget(process.env.MONGODB_URI ?? '')} / database "${dbName}", uploads in ${process.env.UPLOAD_DIR}`);
if (process.env.FXRATES_API_BASE_URL && !process.env.FXRATES_API_BASE_URL.startsWith('https://api.fxratesapi.com')) {
  console.log('FX failure demo: FXRATES_API_BASE_URL is overridden in this terminal, so exchange-rate fetches fail (stale fallback).');
}
require('../main');
