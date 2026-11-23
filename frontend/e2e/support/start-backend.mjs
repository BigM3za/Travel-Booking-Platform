// Owner: Member 1. Starts the REAL backend (compiled AppModule + configureApp, exactly what production
// runs) on an in-memory MongoDB replica set, seeded with the demo data. Used for:
//   - manual checks while building pages:  npm run backend:memory   (port 3000, frontend dev on 3001)
//   - Playwright:                          npm run e2e              (port 3100, frontend on 3101)
//
// It NEVER reads backend/.env and NEVER connects to Atlas:
//   - NODE_ENV=test makes the backend's ConfigModule ignore backend/.env (backend/src/app.module.ts).
//   - MONGODB_URI is always the local in-memory replica set, and is checked before anything starts.
// Every restart starts from a fresh, freshly seeded database; nothing is kept.
//
// Needs `npm ci` and `npm run build` in backend/ first (backend:memory and e2e do the build).
// Settings (all optional): E2E_BACKEND_PORT (3000), E2E_CORS_ORIGINS (http://localhost:3001),
// E2E_SEED_PASSWORD (Travel2026!) - the password of every seeded demo account.
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const backendDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'backend');
const distDir = join(backendDir, 'dist');
if (!existsSync(join(distDir, 'app.module.js'))) {
  console.error('backend/dist is missing: run `npm ci` and `npm run build` in backend/ first.');
  process.exit(1);
}
// Resolve packages (mongodb-memory-server, @nestjs/*, mongoose) from backend/node_modules.
const requireFromBackend = createRequire(join(backendDir, 'package.json'));

const port = Number(process.env.E2E_BACKEND_PORT ?? 3000);
const corsOrigins = process.env.E2E_CORS_ORIGINS ?? 'http://localhost:3001';
const seedPassword = process.env.E2E_SEED_PASSWORD ?? 'Travel2026!';

// Reuse the MongoDB binary the backend tests already downloaded (~780 MB) instead of fetching it again.
process.env.MONGOMS_DOWNLOAD_DIR ??= join(backendDir, 'node_modules', '.cache', 'mongodb-memory-server');
const { MongoMemoryReplSet } = requireFromBackend('mongodb-memory-server');
const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
const uri = replSet.getUri();
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) {
  await replSet.stop();
  throw new Error('Refusing to start: the database is not a local in-memory server.');
}
const uploadDir = mkdtempSync(join(tmpdir(), 'tbp-e2e-uploads-'));

// The environment is set BEFORE the backend modules load: ConfigModule reads it at import time.
Object.assign(process.env, {
  NODE_ENV: 'test',
  PORT: String(port),
  CORS_ORIGINS: corsOrigins,
  MONGODB_URI: uri,
  MONGODB_DB_NAME: 'e2e',
  JWT_ACCESS_SECRET: 'e2e-only-access-secret-at-least-32-bytes-long',
  JWT_REFRESH_SECRET: 'e2e-only-refresh-secret-at-least-32-bytes-long',
  UPLOAD_DIR: uploadDir,
});
// No real keys in the in-memory backend: Stripe and FXRatesAPI calls fail cleanly instead.
for (const key of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'FXRATES_API_KEY']) delete process.env[key];

requireFromBackend('reflect-metadata');
const mongoose = requireFromBackend('mongoose');
const { NestFactory } = requireFromBackend('@nestjs/core');
const { runSeed } = requireFromBackend(join(distDir, 'seed', 'seed.js'));
const { AppModule } = requireFromBackend(join(distDir, 'app.module.js'));
const { configureApp } = requireFromBackend(join(distDir, 'app.setup.js'));

const seedConnection = await mongoose.createConnection(uri, { dbName: 'e2e' }).asPromise();
await runSeed(seedConnection, { password: seedPassword, log: (message) => console.log(`[seed] ${message}`) });
await seedConnection.close();

const app = await NestFactory.create(AppModule, { rawBody: true, logger: ['error', 'warn'] });
configureApp(app);
await app.listen(port);
console.log(`[in-memory backend] http://localhost:${port}/api (Swagger: /api/docs). Database: in-memory, seeded.`);
console.log(`[in-memory backend] demo accounts (e.g. user1@travel.test, admin1@travel.test) use password ${seedPassword}`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  try {
    await app.close();
  } finally {
    await replSet.stop();
    rmSync(uploadDir, { recursive: true, force: true });
    process.exit(0);
  }
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
