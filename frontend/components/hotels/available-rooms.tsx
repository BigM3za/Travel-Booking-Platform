'use client';
// Owner: Member 5. HTL-15: the rooms free for the whole stay, with type, beds, max occupancy, price per night and
// the stay's total, and a way to pick one or more of them to book. "Book" opens Member 6's booking page with the
// picked rooms (A-507); that page assigns the guests per room, holds the rooms and goes on to checkout.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { Money } from '@/components/ui/format';
import { Alert } from '@/components/ui/alert';
import { EmptyState } from '@/components/ui/states';
import { hotelBookingHref, roomSelection, type Stay } from './search-params';
import type { AvailableRoom } from './types';

export function AvailableRooms({
  hotelId,
  stay,
  rooms,
  currency = PLATFORM_CURRENCY,
}: {
  hotelId: string;
  stay: Stay;
  rooms: AvailableRoom[];
  currency?: string;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const summary = roomSelection(rooms, selected);
  const guests = stay.guests;

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (rooms.length === 0) {
    return (
      <EmptyState
        title="No rooms free for these dates"
        description="Every room is booked or blocked for at least one night of this stay. Try other dates."
      />
    );
  }

  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="sr-only">Pick the rooms to book</legend>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {rooms.map((room) => {
            const checked = selected.has(room.id);
            return (
              <li key={room.id}>
                <label className="flex cursor-pointer gap-3 p-4 hover:bg-slate-50 has-[:checked]:bg-primary-soft">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 shrink-0 accent-primary"
                    checked={checked}
                    onChange={() => toggle(room.id)}
                    aria-describedby={`room-${room.id}-details`}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:justify-between">
                    <span className="min-w-0">
                      <span className="block font-medium">{room.name}</span>
                      <span id={`room-${room.id}-details`} className="block text-sm text-muted">
                        {room.type} · {room.beds} {room.beds === 1 ? 'bed' : 'beds'} · sleeps up to {room.maxOccupancy}
                      </span>
                    </span>
                    <span className="shrink-0 sm:text-right">
                      <span className="block font-semibold">
                        <Money amount={room.pricePerNight} currency={currency} /> <span className="text-sm font-normal text-muted">/ night</span>
                      </span>
                      <span className="block text-sm text-muted">
                        <Money amount={room.totalPrice} currency={currency} /> for the stay
                      </span>
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <div
        className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        aria-live="polite"
      >
        {summary.count === 0 ? (
          <p className="text-sm text-muted">Pick one or more rooms to book them together.</p>
        ) : (
          <p className="text-sm">
            <span className="font-medium">
              {summary.count} {summary.count === 1 ? 'room' : 'rooms'}
            </span>{' '}
            · sleeps up to {summary.sleeps} · <Money amount={summary.total} currency={currency} className="font-semibold" /> for
            the stay
          </p>
        )}
        {summary.count > 0 ? (
          <ButtonLink href={hotelBookingHref(hotelId, stay, [...selected])}>
            Book {summary.count === 1 ? 'this room' : `these ${summary.count} rooms`}
          </ButtonLink>
        ) : (
          <span aria-disabled="true" className="inline-flex min-h-10 items-center justify-center rounded-md bg-slate-200 px-4 text-sm font-medium text-subtle">
            Book
          </span>
        )}
      </div>
      {guests !== undefined && summary.count > 0 && summary.sleeps < guests && (
        <Alert tone="warning">
          These rooms sleep up to {summary.sleeps}, but you are {guests} {guests === 1 ? 'guest' : 'guests'}. Pick another room, or
          you won&apos;t be able to place everyone.
        </Alert>
      )}
    </div>
  );
}
