// Owner: Member 1. Shared test helper: an in-memory MongoDB replica set, so transactions work.
// Tests never touch Atlas (CLAUDE.md).
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection } from 'mongoose';

export interface InMemoryMongo {
  uri: string;
  connection: Connection;
  stop(): Promise<void>;
}

export async function startInMemoryMongo(): Promise<InMemoryMongo> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const uri = replSet.getUri();
  const connection = await mongoose.createConnection(uri, { dbName: 'test' }).asPromise();
  return {
    uri,
    connection,
    async stop() {
      await connection.close();
      await replSet.stop();
    },
  };
}
