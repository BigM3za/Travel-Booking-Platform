// Owner: Member 1. Reset after the evaluation: rows marked "Yes - restore" come back as seeded, and what was
// created live ("Yes - remove": NEW-MOD, AL3/H3, the live registration, new bookings, posts...) disappears.
// It empties every collection of the EVALUATION database except the reference data and the FX cache, deletes the
// evaluation upload folder's stored images, and the caller then runs the seed again with the same D.
// It refuses any database whose name doesn't end in "_eval" (checked here again, on the live connection).
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Connection } from 'mongoose';
import { EvalRefusedError } from './eval-config';
import { EVAL_DB_SUFFIX, KEPT_COLLECTIONS } from './seed-list';

/** The names the upload service gives stored images (UploadsService); nothing else is ever deleted. */
const STORED_IMAGE = /^[0-9a-f-]{36}\.(jpg|png)$/;

export async function wipeEvalDatabase(connection: Connection, expectedDbName: string, uploadDir: string): Promise<{ collections: number; documents: number; files: number }> {
  const dbName = connection.db!.databaseName;
  if (!dbName.endsWith(EVAL_DB_SUFFIX) || dbName !== expectedDbName) {
    throw new EvalRefusedError(`Refusing to reset: connected to "${dbName}", not the evaluation database "${expectedDbName}".`);
  }
  let collections = 0;
  let documents = 0;
  for (const { name } of await connection.db!.listCollections({}, { nameOnly: true }).toArray()) {
    if ((KEPT_COLLECTIONS as readonly string[]).includes(name) || name.startsWith('system.')) continue;
    // deleteMany, not drop: the indexes stay.
    const result = await connection.collection(name).deleteMany({});
    collections += 1;
    documents += result.deletedCount;
  }
  let files = 0;
  try {
    for (const name of readdirSync(uploadDir)) {
      if (!STORED_IMAGE.test(name)) continue;
      rmSync(join(uploadDir, name), { force: true });
      files += 1;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return { collections, documents, files };
}
