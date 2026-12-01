// Owner: Member 4. FLT-25: one booking in /bookings/flights. Server-compatible (no client JS).
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Money } from '@/components/ui/format';
import { AirportTime } from './airport-time';
import {
  bookingActions,
  passengerLabel,
  referenceLabel,
  routeLabel,
  statusBadge,
  type FlightBookingListItem,
} from './booking-list-utils';

export function FlightBookingCard({ booking, zones }: { booking: FlightBookingListItem; zones: Map<string, string> }) {
  const badge = statusBadge(booking.status);
  const links = bookingActions(booking);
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
                Departs{' '}
                <AirportTime at={segment.departureAt} local={segment.departureLocalTime} airport={segment.departureAirport} zones={zones} />
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-sm">
            {passengerLabel(booking.passengerCount)} · <Money amount={booking.total} currency={booking.currency} className="font-semibold" />
          </p>
          {links.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {links.map((link) => (
                <ButtonLink key={link.kind} href={link.href} size="sm" variant={link.kind === 'continue' ? 'primary' : 'secondary'}>
                  {link.label}
                </ButtonLink>
              ))}
            </div>
          )}
        </div>
      </article>
    </Card>
  );
}
