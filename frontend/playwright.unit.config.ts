// Owner: Member 1. `npm test`: fast unit tests of pure logic (API helpers, auth helpers, formatters).
// Uses the Playwright test runner that is already in the stack, so no extra package is needed.
// No browser and no server start. Browser tests live in e2e/ and run with `npm run e2e`.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/unit',
  testMatch: '**/*.test.ts',
  fullyParallel: true,
  reporter: 'list',
});
