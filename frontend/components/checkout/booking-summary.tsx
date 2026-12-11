// Owner: Member 6. PAY-02, PAY-04: what is being paid for, and the policies the traveller accepts first.
// Server-compatible (no hooks), used by the checkout and result pages.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly, Money } from '@/components/ui/format';
import { describeTiers, splitLocalTime, type BookingPolicies, type CheckoutBooking, type CheckoutType } from './checkout-utils';

export function BookingSummary({ type, booking }: { type: CheckoutType; booking: CheckoutBooking }) {
  return (
    <Card>
      <CardTitle>{type === 'HOTEL' ? booking.hotelName ?? 'Hotel reservation' : 'Flight booking'}</CardTitle>
      {type === 'HOTEL' ? (
        <div className="mt-3 space-y-2 text-sm">
          <p>
            <DateOnly value={booking.checkIn?.slice(0, 10)} /> → <DateOnly value={booking.checkOut?.slice(0, 10)} />
            {booking.nights ? <span className="text-muted"> · {booking.nights} night{booking.nights === 1 ? '' : 's'}</span> : null}
          </p>
          <ul className="space-y-1">
            {(booking.rooms ?? []).map((room, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2">
                <span>
                  {room.roomName} <span className="text-muted">· {room.adults} adult{room.adults === 1 ? '' : 's'}{room.childrenAges.length ? `, ${room.childrenAges.length} child${room.childrenAges.length === 1 ? '' : 'ren'}` : ''}</span>
                </span>
                <Money amount={room.subtotal} currency={booking.currency} />
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-3 space-y-2 text-sm">
          <ul className="space-y-1">
            {(booking.segments ?? []).map((segment, i) => {
              const local = splitLocalTime(segment.departureLocalTime);
              return (
                <li key={i}>
                  <span className="font-medium">{segment.flightNumber}</span> {segment.departureAirport} → {segment.arrivalAirport}
                  <span className="text-muted">
                    {local && <> · departs <DateOnly value={local.date} />, {local.time} ({segment.departureAirport} local time)</>} · {segment.cabinClass.toLowerCase()}
                  </span>
                </li>
              );
            })}
          </ul>
          {booking.passengerCount ? <p className="text-muted">{booking.passengerCount} passenger{booking.passengerCount === 1 ? '' : 's'}</p> : null}
        </div>
      )}
      <div className="mt-4 flex items-baseline justify-between border-t border-border pt-3">
        <span className="font-medium">Total</span>
        <span className="text-lg font-semibold"><Money amount={booking.total} currency={booking.currency} /></span>
      </div>
      {booking.reference && <p className="mt-2 text-sm text-muted">Reference <span className="font-mono text-foreground">{booking.reference}</span></p>}
    </Card>
  );
}

export function PoliciesCard({ type, policies }: { type: CheckoutType; policies: BookingPolicies['policies'] }) {
  const event = type === 'HOTEL' ? 'check-in' : 'departure';
  return (
    <Card>
      <CardTitle>Policies</CardTitle>
      <p className="mt-1 text-sm text-muted">These are the {type === 'HOTEL' ? "hotel's" : "airline's"} policies saved with your booking. Refunds follow them.</p>
      <h3 className="mt-3 text-sm font-semibold">Cancellation</h3>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
        {describeTiers(policies.cancellationTiers, event).map((line) => <li key={line}>{line}</li>)}
      </ul>
      {type === 'HOTEL' && (policies.checkInTime || policies.checkOutTime) && (
        <>
          <h3 className="mt-3 text-sm font-semibold">Check-in and check-out</h3>
          <p className="mt-1 text-sm">Check-in from {policies.checkInTime ?? '—'}, check-out by {policies.checkOutTime ?? '—'} (hotel local time).</p>
        </>
      )}
      {type === 'FLIGHT' && policies.baggagePolicy && (
        <>
          <h3 className="mt-3 text-sm font-semibold">Baggage</h3>
          <p className="mt-1 text-sm">
            Up to {policies.baggagePolicy.maxExtraBags} extra bag{policies.baggagePolicy.maxExtraBags === 1 ? '' : 's'} per passenger, <Money amount={policies.baggagePolicy.extraBagPrice} currency={PLATFORM_CURRENCY} /> each.
          </p>
        </>
      )}
    </Card>
  );
}
