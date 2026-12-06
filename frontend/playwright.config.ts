// Owner: Member 1. `npm run e2e`: browser tests of each member's main workflow (e2e/*.spec.ts).
// Playwright starts both servers itself, so one command runs everything:
//   1. the REAL backend, freshly built, on an in-memory and freshly seeded MongoDB (e2e/support/start-backend.mjs),
//      on port 3100. It never reads backend/.env and never touches Atlas;
//   2. a production build of Next.js (in .next-e2e, so the dev build in .next is untouched) on port 3101,
//      whose /api and /uploads rewrites point at that backend.
// The ports differ from dev (3000/3001), so `npm run dev` and `npm run backend:memory` can keep running.
// Unit tests of pure logic are separate: `npm test` (playwright.unit.config.ts).
import { defineConfig, devices } from '@playwright/test';

const BACKEND_PORT = 3100;
const FRONTEND_PORT = 3101;
const backendUrl = `http://localhost:${BACKEND_PORT}`;
const frontendUrl = `http://localhost:${FRONTEND_PORT}`;
const ci = !!process.env.CI;

// Both the build (rewrites are fixed at build time) and the server (serverFetch reads BACKEND_URL at runtime)
// need to know where the e2e backend is.
const nextEnv = { NEXT_DIST_DIR: '.next-e2e', BACKEND_URL: backendUrl };

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  // Tests share one seeded database, so each test creates the records it changes (conventions.md section 16).
  fullyParallel: true,
  // The production server and the in-memory replica set share this machine: a few workers keep timings stable.
  workers: ci ? 2 : 4,
  retries: ci ? 1 : 0,
  forbidOnly: ci,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: frontendUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'backend',
      command: 'npm --prefix ../backend run build && node e2e/support/start-backend.mjs',
      env: { E2E_BACKEND_PORT: String(BACKEND_PORT), E2E_CORS_ORIGINS: frontendUrl },
      url: `${backendUrl}/api/docs`,
      // Locally a backend already running on 3100 is reused (it is still the in-memory one: only this
      // config starts something on that port).
      reuseExistingServer: !ci,
      timeout: 300_000,
      stdout: 'pipe',
    },
    {
      name: 'frontend',
      command: `npx next build && npx next start -p ${FRONTEND_PORT}`,
      env: nextEnv,
      url: frontendUrl,
      reuseExistingServer: !ci,
      timeout: 600_000,
    },
  ],
});
