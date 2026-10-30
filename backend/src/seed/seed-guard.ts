// Owner: Member 1. The safety checks of `npm run seed`. The Atlas database is shared by 8 people, so the
// seed refuses to run unless the caller names the target database explicitly (CLAUDE.md: only the
// Team Leader seeds).
import { isValidPassword, PASSWORD_RULE_MESSAGE } from '../common/security/password';

export class SeedRefusedError extends Error {}

/** Reads --confirm=<db> (or --confirm <db>) from the command-line arguments. */
export function readConfirmFlag(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--confirm=')) return arg.slice('--confirm='.length);
    if (arg === '--confirm') return argv[i + 1];
  }
  return undefined;
}

export function assertSeedConfirmed(argv: string[], databaseName: string): void {
  const confirmed = readConfirmFlag(argv);
  if (!confirmed) {
    throw new SeedRefusedError(
      `Refusing to seed: this writes to the database "${databaseName}". ` +
        `If you are the Team Leader and mean it, run: npm run seed -- --confirm=${databaseName}`,
    );
  }
  if (confirmed !== databaseName) {
    throw new SeedRefusedError(
      `Refusing to seed: --confirm=${confirmed} does not match the target database "${databaseName}".`,
    );
  }
}

export function assertSeedPassword(password: string | undefined): asserts password is string {
  if (!password) {
    throw new SeedRefusedError('Refusing to seed: set SEED_PASSWORD in backend/.env (the password of every demo account).');
  }
  if (!isValidPassword(password)) {
    throw new SeedRefusedError(`Refusing to seed: SEED_PASSWORD breaks ACC-01. ${PASSWORD_RULE_MESSAGE}.`);
  }
}

/** The host part of a MongoDB URI, without credentials or options, for display. */
export function describeTarget(uri: string): string {
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, '');
  const withoutCredentials = withoutScheme.includes('@') ? withoutScheme.slice(withoutScheme.lastIndexOf('@') + 1) : withoutScheme;
  return withoutCredentials.split(/[/?]/)[0];
}
