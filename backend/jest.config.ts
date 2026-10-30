import type { Config } from 'jest';

// Same setup as the official NestJS 12 starter: ts-jest, run through
// `node --experimental-vm-modules` (see package.json) so Jest can load NestJS 12's ES-module packages.
const config: Config = {
  rootDir: '.',
  testEnvironment: 'node',
  moduleFileExtensions: ['js', 'json', 'ts'],
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': 'ts-jest' },
  // mongodb-memory-server downloads a MongoDB binary on its first run.
  testTimeout: 120000,
};

export default config;
