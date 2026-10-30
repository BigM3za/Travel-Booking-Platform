// Owner: Member 1 (shared). A-42: USD amounts are numbers rounded to 2 decimals.

/** Round to cents, e.g. an infant's 10% fare or a tiered refund. */
export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/** Stripe works in the smallest currency unit (cents for USD). */
export function toMinorUnits(amount: number): number {
  return Math.round(roundMoney(amount) * 100);
}

export function fromMinorUnits(minor: number): number {
  return roundMoney(minor / 100);
}
