// Owner: Member 1. Boots the real app (same AppModule and configureApp as production) on an in-memory
// MongoDB replica set, so transactions work and Atlas is never touched (CLAUDE.md).
//
//   let t: TestApp;
//   beforeAll(async () => { t = await createTestApp(); });
//   afterAll(async () => { await t.close(); });
//   it('...', async () => { const res = await t.http.get('/api/countries').expect(200); });
import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { Connection } from 'mongoose';
import request from 'supertest';
import TestAgent from 'supertest/lib/agent';
import type * as AppModuleFile from '../../src/app.module';
import type * as AppSetupFile from '../../src/app.setup';

export interface TestApp {
  app: INestApplication;
  /** supertest agent: keeps cookies between requests, like a browser session. */
  http: TestAgent;
  /** The app's Mongoose connection, for arranging data and asserting on the database. */
  connection: Connection;
  close(): Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = replSet.getUri();
  process.env.MONGODB_DB_NAME = 'e2e';

  // Loaded only now, after the environment is set: ConfigModule validates it when AppModule is loaded.
  const { AppModule } = require('../../src/app.module') as typeof AppModuleFile;
  const { configureApp } = require('../../src/app.setup') as typeof AppSetupFile;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: ['error', 'warn'] });
  configureApp(app);
  await app.init();

  const connection = app.get<Connection>(getConnectionToken());
  return {
    app,
    http: request.agent(app.getHttpServer()),
    connection,
    async close() {
      await app.close();
      await replSet.stop();
    },
  };
}
