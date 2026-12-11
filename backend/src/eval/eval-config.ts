// Owner: Member 1. The safety checks and settings of the evaluation scripts (seed, reset, re-apply, check, start).
//
// They run only against a separate evaluation database on the same cluster:
//  - its name comes from EVAL_MONGODB_DB_NAME and must end in "_eval";
//  - --confirm=<that name> must be given and match;
//  - it must differ from MONGODB_DB_NAME (the normal development database is never touched);
//  - Stripe must be in test mode (STRIPE_SECRET_KEY starts with sk_test_);
//  - the demo password (EVAL_PASSWORD) must meet ACC-01.
// Values are never printed: messages name the variable, not its content.
import { DateTime } from 'luxon';
import { isValidPassword, PASSWORD_RULE_MESSAGE } from '../common/security/password';
import { addDays } from '../common/time';
import { EVAL_DB_SUFFIX, HISTORY_MARGIN_DAYS, MAIN_CITY } from './seed-list';

export class EvalRefusedError extends Error {}

export interface EvalArgs {
  date?: string;
  confirm?: string;
  items: string[];
  stripe: boolean;
  all: boolean;
  /** --second-city=<official city id>: replaces Luxor (A-72). */
  secondCity?: string;
}

/** --date=YYYY-MM-DD, --confirm=<db>, --item=A,B (repeatable), --second-city=<city id>, --stripe, --all. */
export function parseArgs(argv: string[]): EvalArgs {
  const args: EvalArgs = { items: [], stripe: false, all: false };
  for (let i = 0; i < argv.length; i++) {
    const [flag, inline] = argv[i].split(/=(.*)/s, 2);
    const value = () => (inline !== undefined ? inline : argv[++i]);
    if (flag === '--date') args.date = value();
    else if (flag === '--confirm') args.confirm = value();
    else if (flag === '--item') args.items.push(...value().split(',').map((s) => s.trim().toUpperCase()).filter(Boolean));
    else if (flag === '--second-city') args.secondCity = value().trim().toLowerCase();
    else if (flag === '--stripe') args.stripe = true;
    else if (flag === '--all') args.all = true;
    else throw new EvalRefusedError(`Unknown option "${argv[i]}".`);
  }
  return args;
}

export interface EvalSettings {
  dbName: string;
  uploadDir: string;
  password: string;
}

/** Checks the database name, the confirmation, the Stripe mode and the password. Never prints a value. */
export function assertEvalSettings(env: NodeJS.ProcessEnv, confirm: string | undefined, options: { needsStripe?: boolean; needsPassword?: boolean } = {}): EvalSettings {
  const dbName = env.EVAL_MONGODB_DB_NAME?.trim();
  if (!dbName) throw new EvalRefusedError('Refusing to run: set EVAL_MONGODB_DB_NAME in backend/.env (for example travel_booking_eval).');
  if (!dbName.endsWith(EVAL_DB_SUFFIX)) {
    throw new EvalRefusedError(`Refusing to run: EVAL_MONGODB_DB_NAME must end with "${EVAL_DB_SUFFIX}" (it is "${dbName}").`);
  }
  if (env.MONGODB_DB_NAME?.trim() === dbName) {
    throw new EvalRefusedError('Refusing to run: EVAL_MONGODB_DB_NAME must differ from MONGODB_DB_NAME (the development database).');
  }
  if (!confirm) throw new EvalRefusedError(`Refusing to run: this writes to "${dbName}". Add --confirm=${dbName} to go ahead.`);
  if (confirm !== dbName) throw new EvalRefusedError(`Refusing to run: --confirm=${confirm} does not match EVAL_MONGODB_DB_NAME ("${dbName}").`);
  if (options.needsStripe !== false) assertStripeTestKey(env.STRIPE_SECRET_KEY);
  const password = env.EVAL_PASSWORD ?? '';
  if (options.needsPassword !== false) {
    if (!password) throw new EvalRefusedError('Refusing to run: set EVAL_PASSWORD in backend/.env (the password of every evaluation account).');
    if (!isValidPassword(password)) throw new EvalRefusedError(`Refusing to run: EVAL_PASSWORD breaks ACC-01. ${PASSWORD_RULE_MESSAGE}.`);
  }
  return { dbName, uploadDir: env.EVAL_UPLOAD_DIR?.trim() || 'uploads-eval', password };
}

/** Payments must be real Stripe TEST transactions: refuse anything but an sk_test_ key. */
export function assertStripeTestKey(key: string | undefined): void {
  if (!key) throw new EvalRefusedError('Refusing to run: STRIPE_SECRET_KEY is not set (payments must be real Stripe test transactions).');
  if (!key.startsWith('sk_test_')) throw new EvalRefusedError('Refusing to run: STRIPE_SECRET_KEY is not a Stripe test key (it must start with sk_test_).');
}

/** Today's date in Cairo, where every Seed List date is counted. */
export function todayInCairo(now = new Date()): string {
  return DateTime.fromJSDate(now, { zone: MAIN_CITY.zone }).toISODate()!;
}

/** The evaluation date D: a real YYYY-MM-DD that is today or later (Cairo). */
export function assertEvalDate(date: string | undefined, now = new Date()): string {
  if (!date) throw new EvalRefusedError('Refusing to run: give the evaluation date, for example --date=2026-12-14.');
  const parsed = DateTime.fromISO(date, { zone: MAIN_CITY.zone });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parsed.isValid) throw new EvalRefusedError(`Refusing to run: --date=${date} is not a valid YYYY-MM-DD date.`);
  if (date < todayInCairo(now)) throw new EvalRefusedError(`Refusing to run: --date=${date} is before today (${todayInCairo(now)}). D must be today or later.`);
  return date;
}

/** The dates of one evaluation: D+n and the past dates of the history rows. */
export class EvalCalendar {
  /** Latest day a history row may use: HISTORY_MARGIN_DAYS before the earlier of today and D. */
  readonly historyEnd: string;
  constructor(readonly d: string, now = new Date()) {
    const today = todayInCairo(now);
    this.historyEnd = addDays(today < d ? today : d, -HISTORY_MARGIN_DAYS);
  }
  /** D+n as YYYY-MM-DD. */
  day(n: number): string {
    return addDays(this.d, n);
  }
  /** A history date: n days before historyEnd (n >= 0). */
  past(n: number): string {
    return addDays(this.historyEnd, -n);
  }
  /** Whole days from a to b (both YYYY-MM-DD). */
  static between(a: string, b: string): number {
    return Math.round(DateTime.fromISO(b).diff(DateTime.fromISO(a), 'days').days);
  }
}
