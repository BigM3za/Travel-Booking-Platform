// Owner: Member 1. Money formatting (GEN-06, ITN-18). Prices come from the backend in a currency code
// (the platform currency EGP for flights and hotels, PLATFORM_CURRENCY; budgets are converted by the backend's ExchangeRatesService). The frontend
// never converts currencies itself: it only formats what the backend sent.
//
//   formatMoney(520, 'USD')   // "$520.00"
//   formatMoney(900)          // "EGP 900.00" (the platform currency by default)
//   formatMoney(1250, 'EGP')  // "EGP 1,250.00"
import { PLATFORM_CURRENCY } from '../config/currency';

export const MONEY_LOCALE = 'en-US';

export function formatMoney(amount: number | null | undefined, currency = PLATFORM_CURRENCY): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  const code = (currency || PLATFORM_CURRENCY).toUpperCase();
  try {
    return new Intl.NumberFormat(MONEY_LOCALE, { style: 'currency', currency: code }).format(amount);
  } catch {
    // Unknown currency code: still show the amount and the code.
    return `${amount.toFixed(2)} ${code}`;
  }
}
