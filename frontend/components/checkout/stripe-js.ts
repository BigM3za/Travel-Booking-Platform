// Owner: Member 6. PAY-01: the small part of Stripe.js v3 that checkout uses. Stripe.js is loaded from
// https://js.stripe.com/v3/ with next/script (no npm package, agreed with the student), so these types
// describe the global it creates. Card numbers are typed into Stripe's own iframe: they never reach our
// JavaScript, our backend or our logs. We only get a PaymentMethod id (pm_...).

export const STRIPE_JS_URL = 'https://js.stripe.com/v3/';

export interface StripeError {
  type?: string;
  code?: string;
  message?: string;
}

export interface StripeCardElement {
  mount(element: HTMLElement): void;
  unmount(): void;
  destroy(): void;
  focus(): void;
  on(event: 'change', handler: (event: { complete: boolean; empty: boolean; error?: StripeError }) => void): void;
  on(event: 'ready', handler: () => void): void;
}

export interface StripeElements {
  create(type: 'card', options?: { hidePostalCode?: boolean; style?: Record<string, unknown> }): StripeCardElement;
}

export interface StripePaymentIntentLite {
  id: string;
  status: string;
}

export interface StripeInstance {
  elements(): StripeElements;
  createPaymentMethod(data: { type: 'card'; card: StripeCardElement }): Promise<{ paymentMethod?: { id: string }; error?: StripeError }>;
  retrievePaymentIntent(clientSecret: string): Promise<{ paymentIntent?: StripePaymentIntentLite; error?: StripeError }>;
  handleNextAction(data: { clientSecret: string }): Promise<{ paymentIntent?: StripePaymentIntentLite; error?: StripeError }>;
}

type StripeFactory = (publishableKey: string) => StripeInstance;

/** The Stripe factory Stripe.js puts on window, or undefined before the script has loaded. */
export function stripeFactory(): StripeFactory | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as { Stripe?: StripeFactory }).Stripe;
}

/** Only a test publishable key is accepted: the platform runs Stripe in test mode (CLAUDE.md, PAY-01). */
export function isTestPublishableKey(key: string | undefined): key is string {
  return typeof key === 'string' && /^pk_test_[A-Za-z0-9]+$/.test(key.trim());
}
