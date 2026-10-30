// Owner: Member 1. CLI for `npm run seed -- --confirm=<database name>`. ONLY the Team Leader runs it on
// Atlas (CLAUDE.md). It reads backend/.env, prints where it will write (host and database only, never
// credentials), refuses without the confirmation flag, and never deletes anything.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import mongoose from 'mongoose';
import { validateEnv } from '../config/env.validation';
import { runSeed } from './seed';
import { assertSeedConfirmed, assertSeedPassword, describeTarget, SeedRefusedError } from './seed-guard';

async function main(): Promise<void> {
  // dist/seed/main.js -> backend/.env
  const envFile = resolve(__dirname, '..', '..', '.env');
  if (existsSync(envFile)) loadEnvFile(envFile);

  const env = validateEnv(process.env);
  console.log(`Seed target: ${describeTarget(env.MONGODB_URI)} / database "${env.MONGODB_DB_NAME}"`);
  assertSeedConfirmed(process.argv.slice(2), env.MONGODB_DB_NAME);
  const password = process.env.SEED_PASSWORD;
  assertSeedPassword(password);

  const connection = await mongoose.createConnection(env.MONGODB_URI, { dbName: env.MONGODB_DB_NAME }).asPromise();
  try {
    await runSeed(connection, { password, log: (message) => console.log(`  ${message}`) });
    console.log('Seed finished.');
  } finally {
    await connection.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(error instanceof SeedRefusedError ? message : `Seed failed: ${message}`);
  process.exit(1);
});
