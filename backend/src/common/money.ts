// Owner: Member 1 (shared). A-42, A-67: platform amounts (EGP) are numbers rounded to 2 decimals.
import { PLATFORM_CURRENCY } from './constants';

/** Round to 2 decimals (piastres for EGP), e.g. an infant's 10% fare or a tiered refund. */
export function roundMoney(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

/** Stripe works in the smallest currency unit (piastres for EGP, cents for USD). */
export function toMinorUnits(amount: number): number {
  return Math.round(roundMoney(amount) * 100);
}

export function fromMinorUnits(minor: number): number {
  return roundMoney(minor / 100);
}

/** Plain text for notifications, e.g. formatMoney(500) -> "500.00 EGP". */
export function formatMoney(amount: number, currency: string = PLATFORM_CURRENCY): string {
  return `${roundMoney(amount).toFixed(2)} ${currency}`;
}
