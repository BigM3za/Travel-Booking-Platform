'use client';
// Owner: Member 4. FLT-21: review the held booking before payment: legs in each airport's local time,
// travellers and bags, and the backend's price breakdown. The hold countdown (FLT-22) stays visible.
// "Edit passengers" re-submits POST /api/flight-bookings (allowed while the hold is pending); "Continue to
// payment" opens Member 6's checkout. Both disappear when the hold runs out.
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly, LocalTime, Money } from '@/components/ui/format';
import { checkoutHref, type BookingDetail, type BookingLeg, type BookingSegmentDetail } from './booking-utils';
import { BaggageHints, FlightPassengerForm, HoldTimer } from './flight-passenger-form';
import { useHoldCountdown } from './use-hold-countdown';

const TYPE_LABEL: Record<string, string> = { ADULT: 'Adult', CHILD: 'Child', INFANT: 'Infant' };

export function FlightBookingSummary({ booking, legs }: { booking: BookingDetail; legs: BookingLeg[] }) {
  const [isEditing, setIsEditing] = useState(false);
  const remainingSeconds = useHoldCountdown(booking.expiresAt);
  const active = booking.status === 'PENDING_PAYMENT' && remainingSeconds > 0;

  if (isEditing && active) {
    return (
      <FlightPassengerForm
        booking={booking}
        legs={legs}
        onSaved={() => setIsEditing(false)}
        onCancel={() => setIsEditing(false)}
      />
    );
  }

  const { pricing } = booking;
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Review your booking</CardTitle>
            <p className="mt-1 text-sm text-muted">
              Seats are held, not confirmed. The booking is confirmed only after payment.
              {booking.reference && <> Reference <span className="font-mono">{booking.reference}</span>.</>}
            </p>
          </div>
          <HoldTimer remainingSeconds={remainingSeconds} expiresAt={booking.expiresAt} />
        </div>
        {!active && (
          <Alert tone="warning" title="Hold expired" className="mt-4">
            The seat hold time has ended. These seats may no longer be reserved, and this booking cannot be paid.
          </Alert>
        )}
      </Card>

      <Card>
        <CardTitle>Flights</CardTitle>
        <ul className="mt-3 divide-y divide-border">
          {booking.segments.map((segment) => (
            <SegmentRow key={`${segment.direction}-${segment.flightId}`} segment={segment} leg={legs.find((leg) => leg.direction === segment.direction)} />
          ))}
        </ul>
        <BaggageHints legs={legs} />
      </Card>

      <Card>
        <CardTitle>Travellers</CardTitle>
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
      </Card>

      <Card>
        <CardTitle>Price</CardTitle>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Fares</dt>
            <dd><Money amount={pricing.fareTotal} currency={pricing.currency} /></dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Extra bags</dt>
            <dd><Money amount={pricing.baggageTotal} currency={pricing.currency} /></dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-border pt-2 text-base font-semibold">
            <dt>Total</dt>
            <dd><Money amount={pricing.total} currency={pricing.currency} /></dd>
          </div>
        </dl>
      </Card>

      {active ? (
        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <ButtonLink href={checkoutHref(booking.id)} fullWidth>Continue to payment</ButtonLink>
          <Button variant="secondary" onClick={() => setIsEditing(true)} fullWidth>Edit passengers</Button>
        </div>
      ) : (
        <ButtonLink href="/flights" variant="secondary" fullWidth>Search flights again</ButtonLink>
      )}
    </div>
  );
}

function SegmentRow({ segment, leg }: { segment: BookingSegmentDetail; leg: BookingLeg | undefined }) {
  return (
    <li className="py-3 text-sm">
      <p className="text-muted">
        {segment.direction === 'OUTBOUND' ? 'Outbound' : 'Return'} · {segment.flightNumber} · {segment.cabinClass.replaceAll('_', ' ')}
      </p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted">Departs {segment.departureAirport}</p>
          <AirportTime at={segment.departureAt} local={segment.departureLocalTime} timeZone={leg?.departureTimeZone ?? null} airport={segment.departureAirport} />
        </div>
        <div>
          <p className="text-xs text-muted">Arrives {segment.arrivalAirport}</p>
          <AirportTime at={segment.arrivalAt} local={segment.arrivalLocalTime} timeZone={leg?.arrivalTimeZone ?? null} airport={segment.arrivalAirport} />
        </div>
      </div>
    </li>
  );
}

/**
 * A time in that airport's own zone. With the airport's IANA zone, the UTC instant is formatted with the
 * zone abbreviation; otherwise the backend's local string is shown, labelled with the airport code.
 */
function AirportTime({ at, local, timeZone, airport }: { at: string; local: string | null; timeZone: string | null; airport: string }) {
  if (timeZone) return <LocalTime value={at} timeZone={timeZone} />;
  if (local) return <span className="tabular-nums">{local.replace('T', ' ')} <span className="text-subtle">{airport} local</span></span>;
  return <LocalTime value={at} timeZone="UTC" />;
}
