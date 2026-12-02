// Owner: Member 6. PAY-01, HTL-17, FLT-23: the outcome of a payment. SSR: the booking and its latest payment
// attempt are read from the backend with the user's cookies on every request, so the page only ever shows what
// the backend says. While Stripe's webhook has not arrived yet, a small client poller re-renders this server page
// every 2 seconds; the page never marks a booking paid by itself.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { BookingSummary } from '@/components/checkout/booking-summary';
import {
  bookingDetailsHref,
  checkoutHref,
  resultState,
  secondsUntil,
  startAgainHref,
  type CheckoutBooking,
  type PaymentDetails,
} from '@/components/checkout/checkout-utils';
import { loadBooking, loadCheckoutParams } from '@/components/checkout/load-checkout';
import { ResultPoller } from '@/components/checkout/result-poller';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';

export const metadata: Metadata = { title: 'Payment result' };

export default async function CheckoutResultPage({ params }: PageProps<'/checkout/[type]/[id]/result'>) {
  const { type, id } = await loadCheckoutParams(params);

  let booking: CheckoutBooking;
  try {
    booking = await loadBooking(type, id);
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound(); // missing, or another user's booking
    return (
      <PageContainer width="narrow">
        <PageHeader title="Payment result" />
        <ErrorState title="We couldn't load this booking" message={errorMessage(error)} />
      </PageContainer>
    );
  }

  const state = resultState(booking);
  let failure: string | undefined;
  if (state === 'failed' && booking.payment) {
    try {
      failure = (await serverFetch<PaymentDetails>(`/payments/${booking.payment.id}`)).failureMessage;
    } catch {
      failure = undefined;
    }
  }
  const canRetry = state === 'failed' && secondsUntil(booking.expiresAt) > 0;

  return (
    <PageContainer width="narrow">
      <PageHeader title="Payment result" />
      <div className="space-y-6">
        {state === 'confirmed' && (
          <Alert tone="success" title={type === 'HOTEL' ? 'Your reservation is confirmed' : 'Your flight booking is confirmed'}>
            <p>
              Reference <span className="font-mono font-semibold">{booking.reference ?? '—'}</span>. We also sent you a notification with the details.
            </p>
            <ButtonLink href={bookingDetailsHref(type, id)} className="mt-3">View booking</ButtonLink>
          </Alert>
        )}
        {state === 'waiting' && (
          <Card>
            <ResultPoller />
          </Card>
        )}
        {state === 'failed' && (
          <Alert tone="danger" title="Payment failed">
            <p>{failure ?? 'Your card was declined.'} Nothing was charged.</p>
            {canRetry ? (
              <ButtonLink href={checkoutHref(type, id)} className="mt-3">Try again</ButtonLink>
            ) : (
              <ButtonLink href={startAgainHref(type, booking)} className="mt-3">Start again</ButtonLink>
            )}
          </Alert>
        )}
        {state === 'unpaid' && (
          <Alert tone="info" title="Not paid yet">
            <p>There is no payment for this booking yet.</p>
            <ButtonLink href={checkoutHref(type, id)} className="mt-3">Go to checkout</ButtonLink>
          </Alert>
        )}
        {state === 'expired' && (
          <Alert tone="warning" title="Your hold expired">
            <p>
              {type === 'HOTEL' ? 'The rooms were released.' : 'The seats were released.'} If a payment went through after the hold ended,
              it is refunded in full automatically.
            </p>
            <ButtonLink href={startAgainHref(type, booking)} className="mt-3">Start again</ButtonLink>
          </Alert>
        )}
        {state === 'cancelled' && (
          <Alert tone="warning" title="This booking was cancelled">
            <ButtonLink href={bookingDetailsHref(type, id)} className="mt-3">View booking</ButtonLink>
          </Alert>
        )}
        <BookingSummary type={type} booking={booking} />
      </div>
    </PageContainer>
  );
}
