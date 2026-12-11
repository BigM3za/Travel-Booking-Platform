// Owner: Member 5. HTL-03, HTL-06: the hotel's rooms (inactive ones too) and the form to add one. SSR + client: the
// rooms are read with the moderator's cookies on every request; the add form runs in the browser and opens the new
// room's page. The hotel is the moderator's ONE hotel, never taken from the URL.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { Metadata } from 'next';
import Link from 'next/link';
import { loadMyHotel } from '@/components/hotels/manage/load-hotel';
import { nightsBetween } from '@/components/hotels/manage/manage-utils';
import { RoomCreateForm } from '@/components/hotels/manage/room-create-form';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Money } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';

export const metadata: Metadata = { title: 'Rooms' };

export default async function HotelRoomsPage() {
  const result = await loadMyHotel();
  const actions = (
    <ButtonLink href="/hotel" variant="secondary">
      Back to dashboard
    </ButtonLink>
  );
  if (!result.hotel) {
    return (
      <PageContainer>
        <PageHeader title="Rooms" actions={actions} />
        <ErrorState title="We couldn't load your hotel" message={result.message} />
      </PageContainer>
    );
  }
  const hotel = result.hotel;

  return (
    <PageContainer>
      <PageHeader
        title="Rooms"
        description="Each room is one bookable unit. Open a room to edit it and set the dates it can be booked."
        actions={actions}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <section aria-labelledby="rooms-list">
          <h2 id="rooms-list" className="sr-only">
            Your rooms
          </h2>
          {hotel.rooms.length === 0 ? (
            <EmptyState title="No rooms yet" description="Add your first room with the form. Travellers can book it once it has dates." />
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
              {hotel.rooms.map((room) => {
                const nights = room.availabilityRanges.reduce((sum, r) => sum + nightsBetween(r.startDate, r.endDate), 0);
                return (
                  <li key={room.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <Link href={`/hotel/rooms/${room.id}`} className="font-medium text-primary hover:underline">
                          Room {room.name}
                        </Link>
                        {!room.isActive && <Badge tone="warning">Inactive</Badge>}
                        {room.isActive && room.availabilityRanges.length === 0 && <Badge tone="warning">No bookable dates</Badge>}
                      </p>
                      <p className="text-sm text-muted">
                        {room.type} · {room.beds} {room.beds === 1 ? 'bed' : 'beds'} · up to {room.maxOccupancy}{' '}
                        {room.maxOccupancy === 1 ? 'guest' : 'guests'}
                      </p>
                      <p className="text-xs text-subtle">
                        {room.availabilityRanges.length === 0
                          ? 'No date ranges'
                          : `${room.availabilityRanges.length} date ${room.availabilityRanges.length === 1 ? 'range' : 'ranges'}, ${nights} nights`}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                      <span className="font-semibold">
                        <Money amount={room.pricePerNight} currency={PLATFORM_CURRENCY} />
                        <span className="text-sm font-normal text-muted"> / night</span>
                      </span>
                      <ButtonLink href={`/hotel/rooms/${room.id}`} variant="secondary" size="sm">
                        Manage<span className="sr-only"> room {room.name}</span>
                      </ButtonLink>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <Card className="space-y-4">
          <CardTitle>Add a room</CardTitle>
          <RoomCreateForm hotelId={hotel.id} />
        </Card>
      </div>
    </PageContainer>
  );
}
