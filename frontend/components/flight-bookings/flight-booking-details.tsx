// Owner: Member 4. FLT-23, FLT-25, FLT-26, PAY-03: one flight booking in full. Server component; only the
// e-ticket and cancel buttons are client islands.
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly, LocalTime, Money } from '@/components/ui/format';
import { AirportTime } from './airport-time';
import { referenceLabel, routeLabel, statusBadge } from './booking-list-utils';
import { detailActions, paymentStatusBadge, refundSummary } from './booking-details-utils';
import type { BookingDetail } from './booking-utils';
import { CancelBooking } from './cancel-booking';
import { ETicketButton } from './e-ticket-button';

const TYPE_LABEL: Record<string, string> = { ADULT: 'Adult', CHILD: 'Child', INFANT: 'Infant' };

export function FlightBookingDetails({
  booking,
  zones,
  now,
  returnTo,
}: {
  booking: BookingDetail;
  zones: Map<string, string>;
  /** The request time, so the hold and departure checks match the server render. */
  now: Date;
  /** This page's path, for the sign-in link if the session ends before a download. */
  returnTo: string;
}) {
  const badge = statusBadge(booking.status);
  const reference = referenceLabel(booking.reference);
  const { actions, note } = detailActions(booking, now);
  const refund = refundSummary(booking);
  const payment = booking.payment ?? null;
  const currency = booking.pricing.currency;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
      <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-xs text-muted">
                {reference.text}
                {reference.reference && <span className="ml-1 font-mono text-foreground">{reference.reference}</span>}
              </p>
              <CardTitle className="mt-1">{routeLabel(booking.segments)}</CardTitle>
              <p className="mt-1 text-sm text-muted">{booking.tripType === 'ROUND_TRIP' ? 'Round trip' : 'One way'}</p>
            </div>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </div>
          <ul className="mt-4 divide-y divide-border">
            {booking.segments.map((segment) => (
              <li key={`${segment.direction}-${segment.flightId}`} className="py-3 text-sm">
                <p className="text-muted">
                  {segment.direction === 'RETURN' ? 'Return' : 'Outbound'} · {segment.flightNumber} ·{' '}
                  {segment.cabinClass.replaceAll('_', ' ').toLowerCase()}
                </p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted">Departs {segment.departureAirport}</p>
                    <AirportTime at={segment.departureAt} local={segment.departureLocalTime} airport={segment.departureAirport} zones={zones} />
                  </div>
                  <div>
                    <p className="text-xs text-muted">Arrives {segment.arrivalAirport}</p>
                    <AirportTime at={segment.arrivalAt} local={segment.arrivalLocalTime} airport={segment.arrivalAirport} zones={zones} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <CardTitle>Travellers</CardTitle>
          {booking.passengers.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No traveller details were added to this booking.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {booking.passengers.map((passenger, index) => (
                <li key={index} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <div>
                    <p className="font-medium">{passenger.fullName}</p>
                    <p className="text-muted">
                      {TYPE_LABEL[passenger.type] ?? passenger.type} · born <DateOnly value={String(passenger.dateOfBirth).slice(0, 10)} />
                    </p>
                  </div>
                  <p className="text-muted">
                    {passenger.extraBags.length === 0
                      ? 'No extra bags'
                      : `${passenger.extraBags.length} extra bag${passenger.extraBags.length === 1 ? '' : 's'}: ${passenger.extraBags.map((bag) => `${bag.weightKg} kg`).join(', ')}`}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardTitle>Price</CardTitle>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Fares</dt>
              <dd><Money amount={booking.pricing.fareTotal} currency={currency} /></dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Extra bags</dt>
              <dd><Money amount={booking.pricing.baggageTotal} currency={currency} /></dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd><Money amount={booking.pricing.total} currency={currency} /></dd>
            </div>
          </dl>
        </Card>

        <Card>
          <CardTitle>Payment and refund</CardTitle>
          <dl className="mt-3 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-muted">Payment</dt>
              <dd className="flex flex-wrap items-center gap-2">
                {payment ? (
                  <>
                    <Badge tone={paymentStatusBadge(payment.status).tone}>{paymentStatusBadge(payment.status).label}</Badge>
                    <Money amount={payment.amount} currency={payment.currency} />
                  </>
                ) : (
                  <span className="text-muted">{booking.status === 'PENDING_PAYMENT' ? 'Not paid yet' : 'No payment'}</span>
                )}
              </dd>
            </div>
            {payment?.succeededAt && (
              <p className="text-xs text-muted">
                Paid <LocalTime value={payment.succeededAt} timeZone="UTC" />
              </p>
            )}
            {refund && (
              <div className="border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="text-muted">Refund</dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <Badge tone={refund.tone}>{refund.label}</Badge>
                    {refund.amount !== null && (
                      <span>
                        <Money amount={refund.amount} currency={currency} /> ({refund.percent}%)
                      </span>
                    )}
                  </dd>
                </div>
                {refund.detail && <p className="mt-1 text-xs text-muted">{refund.detail}</p>}
              </div>
            )}
          </dl>
        </Card>

        {(actions.length > 0 || note) && (
          <Card>
            <CardTitle>Actions</CardTitle>
            <div className="mt-3 space-y-3">
              {actions.map((action) => {
                if (action.kind === 'continue') {
                  return (
                    <ButtonLink key="continue" href={action.href} fullWidth>
                      {action.label}
                    </ButtonLink>
                  );
                }
                if (action.kind === 'eticket') return <ETicketButton key="eticket" href={action.href} returnTo={returnTo} />;
                return <CancelBooking key="cancel" bookingId={booking.id} />;
              })}
              {note && <p className="text-sm text-muted">{note}</p>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
