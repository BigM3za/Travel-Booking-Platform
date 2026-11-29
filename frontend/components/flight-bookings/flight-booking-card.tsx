// Owner: Member 4. FLT-25: one booking in /bookings/flights. Server-compatible (no client JS).
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LocalTime, Money } from '@/components/ui/format';
import {
  bookingAction,
  departureDisplay,
  passengerLabel,
  referenceLabel,
  routeLabel,
  statusBadge,
  type FlightBookingListItem,
  type FlightBookingListSegment,
} from './booking-list-utils';

export function FlightBookingCard({ booking, zones }: { booking: FlightBookingListItem; zones: Map<string, string> }) {
  const badge = statusBadge(booking.status);
  const action = bookingAction(booking);
  const route = routeLabel(booking.segments);
  const reference = referenceLabel(booking.reference);

  return (
    <Card>
      <article aria-label={`${route}, ${badge.label}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs text-muted">
              {reference.text}
              {reference.reference && <span className="ml-1 font-mono text-foreground">{reference.reference}</span>}
            </p>
            <h2 className="mt-1 text-base font-semibold">{route}</h2>
          </div>
          <Badge tone={badge.tone}>{badge.label}</Badge>
        </div>

        <ul className="mt-3 space-y-2">
          {booking.segments.map((segment) => (
            <li key={`${segment.direction}-${segment.flightId}`} className="text-sm">
              <p className="text-muted">
                {segment.direction === 'RETURN' ? 'Return' : 'Outbound'} · {segment.flightNumber} · {segment.departureAirport} →{' '}
                {segment.arrivalAirport} · {segment.cabinClass.replaceAll('_', ' ').toLowerCase()}
              </p>
              <p>
                Departs <Departure segment={segment} zones={zones} />
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm">
            {passengerLabel(booking.passengerCount)} · <Money amount={booking.total} currency={booking.currency} className="font-semibold" />
          </p>
          {action.kind !== 'none' && (
            <ButtonLink href={action.href} size="sm" variant={action.kind === 'continue' ? 'primary' : 'secondary'}>
              {action.label}
            </ButtonLink>
          )}
        </div>
      </article>
    </Card>
  );
}

function Departure({ segment, zones }: { segment: FlightBookingListSegment; zones: Map<string, string> }) {
  const display = departureDisplay(segment, zones);
  if (display.kind === 'zone') return <LocalTime value={display.at} timeZone={display.timeZone} />;
  if (display.kind === 'local') {
    return (
      <span className="tabular-nums">
        {display.text} <span className="text-subtle">{display.label}</span>
      </span>
    );
  }
  return <LocalTime value={display.at} timeZone="UTC" />;
}
