// Owner: Member 1. Money formatting (GEN-06, ITN-18). Prices come from the backend in a currency code
// (USD for flights and hotels; budgets are converted by the backend's ExchangeRatesService). The frontend
// never converts currencies itself: it only formats what the backend sent.
//
//   formatMoney(520, 'USD')   // "$520.00"
//   formatMoney(1250, 'EGP')  // "EGP 1,250.00"
export const MONEY_LOCALE = 'en-US';

export function formatMoney(amount: number | null | undefined, currency = 'USD'): string {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return '—';
  const code = (currency || 'USD').toUpperCase();
  try {
    return new Intl.NumberFormat(MONEY_LOCALE, { style: 'currency', currency: code }).format(amount);
  } catch {
    // Unknown currency code: still show the amount and the code.
    return `${amount.toFixed(2)} ${code}`;
  }
}
