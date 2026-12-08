// Owner: Member 6. PAY-01, PAY-02, PAY-04: the shared checkout for flight and hotel bookings (Member 4's
// flight booking flow and Member 6's hotel booking flow both end here). SSR + Client: the booking, its latest
// payment attempt and its policy snapshot are private and read with the user's cookies on every request, so a
// reload always shows the real state (pay, retry, processing, paid, expired). The policy checkbox and the
// Stripe card form are a client island.
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { BookingSummary, PoliciesCard } from '@/components/checkout/booking-summary';
import { CheckoutForm } from '@/components/checkout/checkout-form';
import {
  bookingDetailsHref,
  checkoutStep,
  resultHref,
  startAgainHref,
  type BookingPolicies,
  type CheckoutBooking,
  type PaymentDetails,
} from '@/components/checkout/checkout-utils';
import { loadBooking, loadCheckoutParams } from '@/components/checkout/load-checkout';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';

export const metadata: Metadata = { title: 'Checkout' };

export default async function CheckoutPage({ params }: PageProps<'/checkout/[type]/[id]'>) {
  const { type, id } = await loadCheckoutParams(params);

  let booking: CheckoutBooking;
  let policies: BookingPolicies;
  try {
    [booking, policies] = await Promise.all([
      loadBooking(type, id),
      serverFetch<BookingPolicies>(`/bookings/${type}/${id}/policies`),
    ]);
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound(); // missing, or another user's booking
    return (
      <PageContainer width="narrow">
        <PageHeader title="Checkout" />
        <ErrorState title="We couldn't load this booking" message={errorMessage(error)} />
      </PageContainer>
    );
  }

  const step = checkoutStep(booking);
  // An attempt is with Stripe (or succeeded and waits for the webhook): the result page shows its outcome.
  if (step === 'processing') redirect(resultHref(type, id));

  let failedMessage: string | undefined;
  if (step === 'retry' && booking.payment) {
    try {
      failedMessage = (await serverFetch<PaymentDetails>(`/payments/${booking.payment.id}`)).failureMessage;
    } catch {
      failedMessage = undefined; // the form still offers a retry; the reason is only extra information
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Checkout"
        description={type === 'HOTEL' ? 'Review your reservation, accept the policies and pay.' : 'Review your flights, accept the policies and pay.'}
      />
      <div className="grid gap-6 md:grid-cols-[1fr_minmax(0,24rem)]">
        <div className="space-y-6">
          <BookingSummary type={type} booking={booking} />
          <PoliciesCard type={type} policies={policies.policies} />
        </div>
        <div>
          {step === 'pay' || step === 'retry' ? (
            <CheckoutForm
              type={type}
              bookingId={id}
              total={booking.total}
              currency={booking.currency}
              expiresAt={booking.expiresAt}
              failedPaymentId={step === 'retry' ? booking.payment?.id : undefined}
              failedMessage={failedMessage}
            />
          ) : step === 'paid' ? (
            <Alert tone="success" title="This booking is already paid">
              <p>Reference {booking.reference ?? '—'}.</p>
              <ButtonLink href={bookingDetailsHref(type, id)} className="mt-3">View booking</ButtonLink>
            </Alert>
          ) : step === 'expired' ? (
            <Alert tone="warning" title="Your hold has expired">
              <p>{type === 'HOTEL' ? 'The rooms were released' : 'The seats were released'} and nothing was charged. Start again to book.</p>
              <ButtonLink href={startAgainHref(type, booking)} className="mt-3">Start again</ButtonLink>
            </Alert>
          ) : (
            <Alert tone="warning" title="This booking was cancelled">
              <ButtonLink href={bookingDetailsHref(type, id)} className="mt-3">View booking</ButtonLink>
            </Alert>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
