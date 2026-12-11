// Owner: Member 6. HTL-21, PAY-03, GEN-11: one of the traveller's hotel reservations with its status, payment
// and refund, and cancellation with a refund preview. SSR + Client: the reservation, its latest payment and its
// latest refund are private and change with payment, cancellation and refund processing, so the server reads
// them with the user's cookies on every request (never cached). Another user's reservation is a 404. The cancel
// dialog is a client island.
//
// HTL-23: Member 5's <BookingReview> adds the review section: the form (or the review, with Edit and Delete) on a
// Completed stay, a note on a Confirmed one, and nothing for any other status. It reads the review with the
// user's cookies on every request, which matches this page's SSR strategy.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly, LocalTime, Money } from '@/components/ui/format';
import { BookingSummary, PoliciesCard } from '@/components/checkout/booking-summary';
import { checkoutHref, isBookingId, type CheckoutBooking } from '@/components/checkout/checkout-utils';
import { CancelReservation } from '@/components/hotel-bookings/cancel-reservation';
import { BookingReview } from '@/components/hotels/booking-review';
import {
  RESERVATIONS_PATH,
  canCancel,
  canContinuePayment,
  paymentText,
  policiesFromSnapshot,
  refundText,
  statusBadge,
  type BookingRefund,
} from '@/components/hotel-bookings/reservation-utils';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Hotel reservation' };

interface ReservationDetail extends CheckoutBooking {
  hotelName: string;
  confirmedAt?: string;
  completedAt?: string;
  createdAt: string;
  policySnapshot?: { cancellationTiers?: { daysBefore: number; refundPercent: number }[]; checkInTime?: string; checkOutTime?: string };
  cancellation?: { cancelledAt: string; cancelledBy: 'USER' | 'PROVIDER'; daysBefore?: number; refundPercent: number; refundAmount: number };
  refund?: BookingRefund | null;
}

export default async function HotelReservationPage({ params }: PageProps<'/bookings/hotels/[id]'>) {
  await requireRole('USER');
  const { id } = await params;
  if (!isBookingId(id)) notFound();

  let booking: ReservationDetail;
  try {
    booking = await serverFetch<ReservationDetail>(`/hotel-bookings/${id}`);
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound(); // missing, or another user's reservation
    return (
      <PageContainer width="narrow">
        <PageHeader title="Hotel reservation" />
        <ErrorState title="We couldn't load this reservation" message={errorMessage(error)} />
      </PageContainer>
    );
  }

  const badge = statusBadge(booking.status);
  const payment = paymentText(booking.payment);
  const refund = refundText(booking.refund, booking.currency);
  const payable = canContinuePayment(booking.status, booking.expiresAt);

  return (
    <PageContainer>
      <PageHeader
        title={booking.hotelName}
        description={<>Reservation {booking.reference ? <span className="font-mono">{booking.reference}</span> : '(no reference until it is paid)'}</>}
        actions={<ButtonLink href={RESERVATIONS_PATH} variant="secondary">All reservations</ButtonLink>}
      />
      <div className="grid gap-6 md:grid-cols-[1fr_minmax(0,22rem)]">
        <div className="space-y-6">
          <BookingSummary type="HOTEL" booking={booking} />
          <PoliciesCard type="HOTEL" policies={policiesFromSnapshot(booking.policySnapshot)} />
        </div>
        <div className="space-y-6">
          <Card>
            <CardTitle>Status</CardTitle>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Reservation</dt>
                <dd><Badge tone={badge.tone}>{badge.label}</Badge></dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Payment</dt>
                <dd><Badge tone={payment.tone}>{payment.label}</Badge></dd>
              </div>
              {refund && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted">Refund</dt>
                  <dd><Badge tone={refund.tone}>{refund.label}</Badge></dd>
                </div>
              )}
              {booking.confirmedAt && (
                <div className="flex justify-between gap-2"><dt className="text-muted">Confirmed</dt><dd><LocalTime value={booking.confirmedAt} timeZone="UTC" /></dd></div>
              )}
              {booking.cancellation && (
                <div className="flex justify-between gap-2"><dt className="text-muted">Cancelled</dt><dd><LocalTime value={booking.cancellation.cancelledAt} timeZone="UTC" /></dd></div>
              )}
            </dl>
            {booking.refund?.status === 'FAILED' && booking.refund.failureMessage && (
              <Alert tone="danger" className="mt-3" title="The refund could not be sent">{booking.refund.failureMessage}</Alert>
            )}
          </Card>

          {booking.cancellation && (
            <Card>
              <CardTitle>Cancellation</CardTitle>
              <p className="mt-2 text-sm">
                {booking.cancellation.cancelledBy === 'PROVIDER' ? 'Cancelled by the hotel' : 'Cancelled by you'}
                {booking.cancellation.daysBefore !== undefined && <> {booking.cancellation.daysBefore} day{booking.cancellation.daysBefore === 1 ? '' : 's'} before check-in</>}.
                {' '}Refund: {booking.cancellation.refundPercent}% = <Money amount={booking.cancellation.refundAmount} currency={booking.currency} />.
              </p>
            </Card>
          )}

          {payable && (
            <Alert tone="warning" title="Not paid yet">
              <p>Pay before the hold ends to keep these rooms.</p>
              <ButtonLink href={checkoutHref('HOTEL', booking.id)} className="mt-3">Continue to payment</ButtonLink>
            </Alert>
          )}
          {booking.status === 'EXPIRED' && (
            <Alert tone="info" title="This hold expired">The rooms were released and nothing was charged.</Alert>
          )}
          {booking.status === 'COMPLETED' && (
            <Alert tone="success" title="Stay completed">
              You stayed from <DateOnly value={booking.checkIn?.slice(0, 10)} /> to <DateOnly value={booking.checkOut?.slice(0, 10)} />.
            </Alert>
          )}
          <BookingReview bookingId={booking.id} status={booking.status} />
          {canCancel(booking.status) && <CancelReservation bookingId={booking.id} />}
        </div>
      </div>
    </PageContainer>
  );
}
