// Owner: Member 1 (shared with Member 2). ACC-01, GEN-13, A-51.
// The one way passwords are hashed and checked. Member 2's auth and the seed must both use it,
// otherwise seeded accounts couldn't log in.
import { compare, hash } from 'bcryptjs';

/** bcrypt cost factor (salted, slow on purpose). */
export const PASSWORD_HASH_ROUNDS = 12;

/** ACC-01: at least 8 characters, including at least one letter and one digit. */
export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
export const PASSWORD_RULE_MESSAGE = 'Password must have at least 8 characters, including a letter and a digit';

export function isValidPassword(plain: string): boolean {
  return PASSWORD_RULE.test(plain);
}

export function hashPassword(plain: string): Promise<string> {
  return hash(plain, PASSWORD_HASH_ROUNDS);
}

export function verifyPassword(plain: string, passwordHash: string): Promise<boolean> {
  return compare(plain, passwordHash);
}
