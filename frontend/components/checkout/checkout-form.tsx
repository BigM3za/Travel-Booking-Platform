'use client';
// Owner: Member 6. PAY-01, PAY-02, PAY-04: accept the booking policies, then pay with a card through Stripe.
//
// 1. The traveller ticks "I accept" and the form records it (POST /bookings/:type/:id/accept-policies).
// 2. Stripe.js turns the card in its own iframe into a PaymentMethod id (pm_...). Card data never touches our
//    backend or logs.
// 3. The backend charges the amount IT computed for the booking: POST /payments, or POST /payments/:id/retry
//    after a failed attempt. The browser never sends an amount.
// 4. A declined card shows Stripe's reason and the form stays open for another try while the hold lasts.
//    Otherwise the traveller goes to the result page, which waits for the signed webhook to confirm.
import Script from 'next/script';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Money } from '@/components/ui/format';
import { Checkbox } from '@/components/ui/input';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage, isApiError } from '@/lib/api/errors';
import {
  formatCountdown,
  resultHref,
  secondsUntil,
  type CheckoutType,
  type PaymentAttempt,
  type PaymentDetails,
} from './checkout-utils';
import { STRIPE_JS_URL, isTestPublishableKey, stripeFactory, type StripeCardElement, type StripeInstance } from './stripe-js';

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;

export interface CheckoutFormProps {
  type: CheckoutType;
  bookingId: string;
  total: number;
  currency: string;
  expiresAt: string;
  /** The latest failed attempt: paying again uses POST /payments/:id/retry. */
  failedPaymentId?: string;
  /** Why that attempt failed, from GET /payments/:id. */
  failedMessage?: string;
}

export function CheckoutForm(props: CheckoutFormProps) {
  const { type, bookingId, total, currency, expiresAt } = props;
  const router = useRouter();
  const cardHost = useRef<HTMLDivElement>(null);
  const stripeRef = useRef<StripeInstance | null>(null);
  const cardRef = useRef<StripeCardElement | null>(null);

  const [stripeState, setStripeState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [cardComplete, setCardComplete] = useState(false);
  const [cardError, setCardError] = useState<string>();
  const [accepted, setAccepted] = useState(false);
  const [acceptError, setAcceptError] = useState<string>();
  const [formError, setFormError] = useState<string | undefined>(props.failedMessage);
  const [failedPaymentId, setFailedPaymentId] = useState(props.failedPaymentId);
  const [submitting, setSubmitting] = useState(false);
  const [remaining, setRemaining] = useState(() => secondsUntil(expiresAt));

  const keyOk = isTestPublishableKey(PUBLISHABLE_KEY);
  const expired = remaining <= 0;

  // The hold countdown (HTL-18, FLT-22): when it ends the backend releases the rooms or seats.
  useEffect(() => {
    const timer = window.setInterval(() => setRemaining(secondsUntil(expiresAt)), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    if (expired) router.refresh(); // the server page then shows "hold expired"
  }, [expired, router]);

  const mountCard = useCallback(() => {
    const factory = stripeFactory();
    if (!keyOk || !factory || !cardHost.current || cardRef.current) return;
    const stripe = factory(PUBLISHABLE_KEY!.trim());
    const card = stripe.elements().create('card', {
      hidePostalCode: true,
      style: { base: { fontSize: '16px' } },
    });
    card.on('change', (event) => {
      setCardComplete(event.complete);
      setCardError(event.error?.message);
    });
    card.mount(cardHost.current);
    stripeRef.current = stripe;
    cardRef.current = card;
    setStripeState('ready');
  }, [keyOk]);

  // Mount here as well as in <Script onReady>: once Stripe.js is cached, next/script calls onReady only once per
  // component. In dev, React Strict Mode runs this cleanup and then the effect again, so without the mount below the
  // card destroyed by the cleanup never comes back. mountCard is a no-op until Stripe.js has loaded or if a card exists.
  useEffect(() => {
    mountCard();
    return () => {
      cardRef.current?.destroy();
      cardRef.current = null;
    };
  }, [mountCard]);

  async function pay() {
    setFormError(undefined);
    setAcceptError(undefined);
    if (!accepted) {
      setAcceptError('Accept the booking policies to continue.');
      return;
    }
    const stripe = stripeRef.current;
    const card = cardRef.current;
    if (!stripe || !card) return;
    if (!cardComplete) {
      setCardError((current) => current ?? 'Enter your complete card details.');
      card.focus();
      return;
    }

    setSubmitting(true);
    try {
      // PAY-02: stored with its time and a copy of the policies before any charge.
      await apiClient.post(`/bookings/${type}/${bookingId}/accept-policies`, { body: { accepted: true } });

      const { paymentMethod, error } = await stripe.createPaymentMethod({ type: 'card', card });
      if (error || !paymentMethod) {
        setCardError(error?.message ?? 'Stripe could not read this card.');
        return;
      }

      const attempt = failedPaymentId
        ? await apiClient.post<PaymentAttempt>(`/payments/${failedPaymentId}/retry`, { body: { paymentMethodId: paymentMethod.id } })
        : await apiClient.post<PaymentAttempt>('/payments', { body: { bookingType: type, bookingId, paymentMethodId: paymentMethod.id } });

      if (attempt.status === 'FAILED') {
        setFailedPaymentId(attempt.id);
        setFormError(await failureReason(attempt.id));
        return;
      }

      // Some test cards ask for 3-D Secure: Stripe shows its own dialog, then the webhook decides.
      if (attempt.clientSecret) {
        const { paymentIntent } = await stripe.retrievePaymentIntent(attempt.clientSecret);
        if (paymentIntent?.status === 'requires_action') {
          const next = await stripe.handleNextAction({ clientSecret: attempt.clientSecret });
          if (next.error) {
            setFormError(next.error.message ?? 'The card was not authenticated.');
            return; // the webhook marks this attempt failed; the result page and a reload offer a retry
          }
        }
      }
      router.push(resultHref(type, bookingId));
    } catch (error) {
      if (isApiError(error) && ['PAYMENT_RETRY_REQUIRED', 'PAYMENT_ALREADY_IN_PROGRESS', 'PAYMENT_RETRY_NOT_ALLOWED'].includes(error.code)) {
        router.refresh(); // another tab or an earlier attempt changed the state: re-read it from the server
      }
      if (isApiError(error) && error.code === 'POLICY_ACCEPTANCE_REQUIRED') setAcceptError(error.message);
      else setFormError(errorMessage(error)); // the backend's own words, never hidden
    } finally {
      setSubmitting(false);
    }
  }

  if (!keyOk) {
    return (
      <Alert tone="danger" title="Card payments are not set up on this computer">
        NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (a pk_test_ key) is missing from frontend/.env.local. Ask Member 6 for the test
        key, then restart the frontend.
      </Alert>
    );
  }

  return (
    <div className="space-y-5">
      <Script src={STRIPE_JS_URL} onReady={mountCard} onError={() => setStripeState('unavailable')} />

      <p className={expired ? 'text-sm font-medium text-danger' : 'text-sm text-muted'} aria-live="polite">
        {expired ? 'Your hold has expired.' : <>Your hold ends in <span className="font-semibold text-foreground tabular-nums">{formatCountdown(remaining)}</span>. Pay before then to keep it.</>}
      </p>

      {failedPaymentId && !formError && (
        <Alert tone="warning" title="Your last payment did not go through">Try again with the same or another card.</Alert>
      )}
      {formError && <Alert tone="danger" title="Payment failed">{formError}</Alert>}

      <div>
        <Checkbox
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          aria-invalid={acceptError ? true : undefined}
          aria-describedby={acceptError ? 'accept-error' : undefined}
          label="I have read and accept the cancellation and booking policies above."
        />
        {acceptError && <p id="accept-error" className="mt-1 text-sm text-danger">{acceptError}</p>}
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium" htmlFor="card-element">Card</label>
        <div
          id="card-element"
          ref={cardHost}
          className="min-h-11 rounded-md border border-border-strong bg-surface px-3 py-3"
          aria-invalid={cardError ? true : undefined}
          aria-describedby={cardError ? 'card-error' : 'card-hint'}
        />
        {stripeState === 'loading' && <p className="mt-1 text-sm text-muted">Loading the secure card form…</p>}
        {stripeState === 'unavailable' && <p className="mt-1 text-sm text-danger">Stripe could not be loaded. Check your connection and reload the page.</p>}
        {cardError ? (
          <p id="card-error" className="mt-1 text-sm text-danger">{cardError}</p>
        ) : (
          <p id="card-hint" className="mt-1 text-xs text-subtle">Test mode: 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined. Any future date and CVC.</p>
        )}
      </div>

      <Button fullWidth loading={submitting} disabled={stripeState !== 'ready' || expired} onClick={pay}>
        {failedPaymentId ? 'Try again: pay ' : 'Pay '}
        <Money amount={total} currency={currency} />
      </Button>
      <p className="text-xs text-subtle">The amount is set by our server from your booking. Your booking is confirmed only after Stripe confirms the payment.</p>
    </div>
  );
}

async function failureReason(paymentId: string): Promise<string> {
  try {
    const details = await apiClient.get<PaymentDetails>(`/payments/${paymentId}`);
    return details.failureMessage ?? 'Your card was declined.';
  } catch {
    return 'Your card was declined.';
  }
}
