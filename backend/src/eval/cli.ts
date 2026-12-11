// Owner: Member 1. Command line of the final evaluation scripts (run from backend/, Team Leader only):
//
//   npm run seed:eval    -- --date=2026-12-14 --confirm=travel_booking_eval [--second-city=frankfurt]
//   npm run check:eval   -- --confirm=travel_booking_eval [--stripe] [--second-city=frankfurt]
//   npm run reapply:eval -- --confirm=travel_booking_eval --item=all        (or HOLD-F5, U4, S1, FX1, FX-STALE)
//   npm run reset:eval   -- --date=2026-12-14 --confirm=travel_booking_eval [--second-city=frankfurt]
//
// --second-city replaces Luxor with another OFFICIAL city while the official datasets lack Luxor (A-72).
//
// Every command works only on EVAL_MONGODB_DB_NAME (must end in "_eval", must match --confirm, must differ from
// MONGODB_DB_NAME), never on the development database. It reads backend/.env, prints only the host and the
// database name, and never prints a key or a password (the passwords go to eval-kit/, which is git-ignored).
import { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SchedulerRegistry } from '@nestjs/schedule';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import type * as AppModuleFile from '../app.module';
import { describeTarget } from '../seed/seed-guard';
import { resolveUploadDir } from '../uploads/uploads.service';
import { assertEvalDate, assertEvalSettings, EvalRefusedError, parseArgs } from './eval-config';
import { formatCheck, runEvalCheck } from './eval-check';
import { writeEvalKit } from './eval-kit';
import { REAPPLY_ALL, REAPPLY_ITEMS, ReapplyItem, readEvalMeta, reapply } from './eval-reapply';
import { wipeEvalDatabase } from './eval-reset';
import { describeSubstitution } from './eval-plan';
import { evalServices, EvalSeedError, runEvalSeed } from './eval-seed';

const BACKEND_ROOT = resolve(__dirname, '..', '..');
const REPO_ROOT = resolve(BACKEND_ROOT, '..');
const KIT_DIR = resolve(REPO_ROOT, 'eval-kit');
const COMMANDS = ['seed', 'reset', 'reapply', 'check'] as const;
type Command = (typeof COMMANDS)[number];

async function main(): Promise<number> {
  const envFile = resolve(BACKEND_ROOT, '.env');
  // Values already set in the terminal win over backend/.env (loadEnvFile never overwrites them).
  if (existsSync(envFile)) loadEnvFile(envFile);
  const [command, ...rest] = process.argv.slice(2);
  if (!COMMANDS.includes(command as Command)) throw new EvalRefusedError(`Usage: node dist/eval/cli.js <${COMMANDS.join('|')}> [options]`);
  const args = parseArgs(rest);
  const writes = command === 'seed' || command === 'reset';
  const settings = assertEvalSettings(process.env, args.confirm, { needsStripe: writes || command === 'reapply', needsPassword: writes });
  const d = writes ? assertEvalDate(args.date) : undefined;
  const items = command === 'reapply' ? reapplyItems(args.items) : [];
  if (args.secondCity !== undefined && command === 'reapply') throw new EvalRefusedError('--second-city applies to seed, reset and check only.');

  // The Nest app below connects to the evaluation database and stores images in the evaluation upload folder.
  process.env.MONGODB_DB_NAME = settings.dbName;
  process.env.UPLOAD_DIR = settings.uploadDir;
  console.log(`Evaluation target: ${describeTarget(process.env.MONGODB_URI ?? '')} / database "${settings.dbName}", uploads in ${settings.uploadDir}`);

  const { AppModule } = require('../app.module') as typeof AppModuleFile;
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  // No scheduled job runs inside the script: the backend runs them.
  app.get(SchedulerRegistry).getCronJobs().forEach((job) => job.stop());
  try {
    // Belt and braces: the live connection must be the evaluation database before anything is read or written.
    const connected = evalServices(app).connection.db?.databaseName;
    if (connected !== settings.dbName) throw new EvalRefusedError(`Refusing to run: connected to "${connected}", not "${settings.dbName}".`);
    if (command === 'check') return await printCheck(app, args.stripe, args.secondCity);
    if (command === 'reapply') return await runReapply(app, items, args.all);

    if (command === 'reset') {
      const previous = await readEvalMeta(app).catch(() => null);
      if (previous && previous.d !== d) console.log(`Note: the data was seeded with D=${previous.d}; it is now reseeded with D=${d}.`);
      const wiped = await wipeEvalDatabase(evalServices(app).connection, settings.dbName, resolveUploadDir(settings.uploadDir));
      console.log(`Reset: emptied ${wiped.collections} collections (${wiped.documents} documents) and ${wiped.files} uploaded images; reference data and FX cache kept.`);
    }
    const result = await runEvalSeed(app, { d: d!, password: settings.password, secondCity: args.secondCity, log: (m) => console.log(`  ${m}`) });
    if (result.plan.secondCity.substituted) console.log(`\n${describeSubstitution(result.plan)}\n`);
    for (const item of ['HOLD-F5', 'U4'] as ReapplyItem[]) {
      const r = await reapply(app, item, { password: settings.password });
      console.log(`  ${item}: ${r.details}`);
    }
    const kit = await writeEvalKit(app, KIT_DIR, settings.password);
    console.log(`Evaluator kit written to ${kit} (git-ignored: never commit it).`);
    for (const warning of result.warnings) console.log(`WARNING ${warning}`);
    console.log('S1 needs a browser session: log in as U2, then run re-apply --item=S1 right before ACC-S06.');
    return await printCheck(app, false, args.secondCity);
  } finally {
    await app.close();
  }
}

async function printCheck(app: INestApplicationContext, stripe: boolean, secondCity?: string): Promise<number> {
  const rows = await runEvalCheck(app, { stripe, stripeSecretKey: process.env.STRIPE_SECRET_KEY, kitDir: KIT_DIR, repoRoot: REPO_ROOT, secondCity });
  const substitution = rows.find((r) => r.id === 'SECOND-CITY');
  if (substitution) console.log(`\n${substitution.details}`);
  console.log(`\nSeed ID | Ready? | details\n${formatCheck(rows)}`);
  const missing = rows.filter((r) => r.status === 'MISSING').length;
  console.log(`\n${rows.filter((r) => r.status === 'OK').length} OK, ${missing} MISSING, ${rows.filter((r) => r.status === 'MANUAL').length} MANUAL.`);
  return missing ? 2 : 0;
}

/** The items to re-apply, checked before anything connects to the database. */
function reapplyItems(requested: string[]): ReapplyItem[] {
  if (!requested.length) throw new EvalRefusedError(`Choose what to re-apply: --item=all or one of ${REAPPLY_ITEMS.join(', ')} (comma-separated).`);
  const items = requested.includes('ALL') ? REAPPLY_ALL : requested;
  const unknown = items.filter((i) => !(REAPPLY_ITEMS as readonly string[]).includes(i));
  if (unknown.length) throw new EvalRefusedError(`Unknown item(s): ${unknown.join(', ')}. Choose from ${REAPPLY_ITEMS.join(', ')} or all.`);
  return items as ReapplyItem[];
}

async function runReapply(app: INestApplicationContext, items: ReapplyItem[], allSessions: boolean): Promise<number> {
  let failed = 0;
  for (const item of items) {
    const r = await reapply(app, item, { password: process.env.EVAL_PASSWORD ?? 'Wrong-password-1', allSessions });
    console.log(`${item.padEnd(8)} | ${r.ok ? 'OK' : 'NOT DONE'} | ${r.details}`);
    if (!r.ok) failed += 1;
  }
  return failed ? 2 : 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    const known = error instanceof EvalRefusedError || error instanceof EvalSeedError;
    console.error(known ? (error as Error).message : `Evaluation script failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exit(1);
  });
