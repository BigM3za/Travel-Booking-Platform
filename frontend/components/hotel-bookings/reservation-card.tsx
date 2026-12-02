// Owner: Member 6. HTL-20, GEN-11: one reservation in "My hotel reservations". Server-compatible (no hooks).
import Link from 'next/link';
import { checkoutHref, type BookingStatus } from '@/components/checkout/checkout-utils';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateOnly, Money } from '@/components/ui/format';
import { canContinuePayment, reservationHref, statusBadge } from './reservation-utils';

export interface ReservationListItem {
  id: string;
  status: BookingStatus;
  hotelName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: { roomName: string }[];
  total: number;
  currency: string;
  expiresAt: string;
  reference?: string;
}

export function ReservationCard({ booking, now }: { booking: ReservationListItem; now: number }) {
  const badge = statusBadge(booking.status);
  return (
    <Card className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link href={reservationHref(booking.id)} className="font-semibold hover:underline">{booking.hotelName}</Link>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>
      <p className="text-sm">
        <DateOnly value={booking.checkIn.slice(0, 10)} /> → <DateOnly value={booking.checkOut.slice(0, 10)} />
        <span className="text-muted"> · {booking.nights} night{booking.nights === 1 ? '' : 's'} · {booking.rooms.length} room{booking.rooms.length === 1 ? '' : 's'}</span>
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          <Money amount={booking.total} currency={booking.currency} />
          {booking.reference && <span className="ml-2 font-mono text-muted">{booking.reference}</span>}
        </span>
        <div className="flex gap-2">
          {canContinuePayment(booking.status, booking.expiresAt, now) && (
            <ButtonLink href={checkoutHref('HOTEL', booking.id)} size="sm">Continue to payment</ButtonLink>
          )}
          <ButtonLink href={reservationHref(booking.id)} size="sm" variant="secondary">View details</ButtonLink>
        </div>
      </div>
    </Card>
  );
}
