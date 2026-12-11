// Owner: Member 1. Boots the real app (same AppModule and configureApp as production) on an in-memory
// MongoDB replica set, so transactions work and Atlas is never touched (CLAUDE.md).
//
//   let t: TestApp;
//   beforeAll(async () => { t = await createTestApp(); });
//   afterAll(async () => { await t.close(); });
//   it('...', async () => { const res = await t.http.get('/api/countries').expect(200); });
//
// Options:
//   fakeAuth: true   -> requests may send `x-test-user: {"id":"...","role":"USER","email":"..."}` and the app
//                       sees that user on request.user, exactly where Member 2's guard will put it (A-53).
//                       TEST ONLY: production code has no such header. Use asUser() to build it.
//   imports: [...]   -> extra Nest modules for the test (e.g. a test-only controller).
//   dbName: "x_eval" -> the database name on the in-memory server (default "e2e").
import { INestApplication, Type } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { NextFunction, Request, Response } from 'express';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import TestAgent from 'supertest/lib/agent';
import type * as AppModuleFile from '../../src/app.module';
import type * as AppSetupFile from '../../src/app.setup';
import type { AuthUser } from '../../src/common/auth/auth-user';

export const TEST_USER_HEADER = 'x-test-user';

export interface TestAppOptions {
  fakeAuth?: boolean;
  imports?: Type<unknown>[];
  /** Database name on the in-memory server (default "e2e"), e.g. one ending in "_eval" for the evaluation scripts. */
  dbName?: string;
}

export interface TestApp {
  app: INestApplication;
  /** supertest agent: keeps cookies between requests, like a browser session. */
  http: TestAgent;
  /** The app's Mongoose connection, for arranging data and asserting on the database. */
  connection: Connection;
  /** Temporary folder used as UPLOAD_DIR; deleted by close(). */
  uploadDir: string;
  close(): Promise<void>;
}

/** Header value for fakeAuth: t.http.get('/api/notifications').set(...asUser(user)) */
export function asUser(user: AuthUser): [string, string] {
  return [TEST_USER_HEADER, JSON.stringify(user)];
}

export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uploadDir = mkdtempSync(join(tmpdir(), 'tbp-uploads-'));
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = 'test-only-access-secret-at-least-32-bytes';
  process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-at-least-32-bytes';
  process.env.MONGODB_URI = replSet.getUri();
  process.env.MONGODB_DB_NAME = options.dbName ?? 'e2e';
  process.env.UPLOAD_DIR = uploadDir;

  // Loaded only now, after the environment is set: ConfigModule validates it when AppModule is loaded.
  const { AppModule } = require('../../src/app.module') as typeof AppModuleFile;
  const { configureApp } = require('../../src/app.setup') as typeof AppSetupFile;

  const builder = Test.createTestingModule({ imports: [AppModule, ...(options.imports ?? [])] });
  if (options.fakeAuth) {
    // Test-only bypass for existing module tests. Production never trusts x-test-user.
    const { JwtAuthGuard } = require('../../src/accounts/guards/jwt-auth.guard');
    builder.overrideProvider(JwtAuthGuard).useValue({ canActivate: () => true });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: ['error', 'warn'] });
  if (options.fakeAuth) {
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const header = req.header(TEST_USER_HEADER);
      if (header) (req as unknown as { user: AuthUser }).user = JSON.parse(header) as AuthUser;
      next();
    });
  }
  configureApp(app);
  await app.init();
  // Scheduled jobs (hold expiry, completion, Departed, payment expiry) never run on their own in tests:
  // a job firing mid-test would race the test's own data and mocked Stripe answers. Tests call the job
  // methods directly when they need them.
  app.get(SchedulerRegistry).getCronJobs().forEach((job) => job.stop());

  const connection = app.get<Connection>(getConnectionToken());
  return {
    app,
    http: request.agent(app.getHttpServer()),
    connection,
    uploadDir,
    async close() {
      await app.close();
      await replSet.stop();
      rmSync(uploadDir, { recursive: true, force: true });
    },
  };
}
