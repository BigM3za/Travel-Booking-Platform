// Owner: Member 5. HTL-04, HTL-05, HTL-06, HTL-08: one room. Edit its beds, occupancy and price; deactivate, reactivate
// or delete it; manage its bookable date ranges; block and unblock dates; and see it night by night. SSR + client: the
// room and its status are read with the moderator's cookies on every request; the editors run in the browser and
// refresh the page. The room must belong to the moderator's ONE hotel: any other id is a 404.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AvailabilityRanges } from '@/components/hotels/manage/availability-ranges';
import { hotelToday, loadMyHotel } from '@/components/hotels/manage/load-hotel';
import { groupBlocks, readStatusWindow, shiftWindow, statusWindowHref } from '@/components/hotels/manage/manage-utils';
import { RoomBlocks } from '@/components/hotels/manage/room-blocks';
import { RoomEditForm, RoomStatusActions } from '@/components/hotels/manage/room-edit-form';
import { BookedList, RoomStatusGrid, StatusLegend } from '@/components/hotels/manage/room-status-grid';
import { StatusWindowForm } from '@/components/hotels/manage/status-window-form';
import type { HotelStatusView } from '@/components/hotels/types';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly } from '@/components/ui/format';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';

export const metadata: Metadata = { title: 'Room' };

export default async function HotelRoomPage({ params, searchParams }: PageProps<'/hotel/rooms/[id]'>) {
  const { id } = await params;
  const result = await loadMyHotel();
  const back = (
    <ButtonLink href="/hotel/rooms" variant="secondary">
      All rooms
    </ButtonLink>
  );
  if (!result.hotel) {
    return (
      <PageContainer>
        <PageHeader title="Room" actions={back} />
        <ErrorState title="We couldn't load your hotel" message={result.message} />
      </PageContainer>
    );
  }
  const hotel = result.hotel;
  const room = hotel.rooms.find((r) => r.id === id);
  if (!room) notFound();

  const today = await hotelToday(hotel.cityId);
  const window = { ...readStatusWindow(await searchParams, today), roomId: undefined };
  const pathname = `/hotel/rooms/${room.id}`;
  let view: HotelStatusView | undefined;
  let viewError: string | undefined;
  try {
    view = await serverFetch<HotelStatusView>(`/hotels/${hotel.id}/availability`, {
      query: { from: window.from, to: window.to, roomId: room.id },
    });
  } catch (error) {
    if (!isApiError(error)) throw error;
    viewError = errorMessage(error);
  }
  const nights = view?.rooms[0]?.nights ?? [];

  return (
    <PageContainer>
      <PageHeader
        title={`Room ${room.name}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {room.type}
            <Badge tone={room.isActive ? 'success' : 'warning'}>{room.isActive ? 'Active' : 'Inactive'}</Badge>
          </span>
        }
        actions={back}
      />
      {!room.isActive && (
        <Alert tone="warning" className="mb-6">
          This room is inactive: it is hidden from search and can&apos;t be booked until you reactivate it.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <Card className="space-y-4">
          <CardTitle>Room details</CardTitle>
          <RoomEditForm hotelId={hotel.id} room={room} />
          <hr className="border-border" />
          <RoomStatusActions hotelId={hotel.id} room={room} />
        </Card>
        <Card className="space-y-4">
          <CardTitle>Bookable dates</CardTitle>
          <AvailabilityRanges hotelId={hotel.id} roomId={room.id} ranges={room.availabilityRanges} today={today} />
        </Card>
      </div>

      <Card className="mt-6 space-y-4">
        <CardTitle>Night by night</CardTitle>
        <StatusWindowForm pathname={pathname} window={window} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusLegend />
          <div className="flex gap-2">
            <ButtonLink href={statusWindowHref(pathname, shiftWindow(window, -1))} variant="secondary" size="sm">
              ← Earlier
            </ButtonLink>
            <ButtonLink href={statusWindowHref(pathname, shiftWindow(window, 1))} variant="secondary" size="sm">
              Later →
            </ButtonLink>
          </div>
        </div>
        {viewError ? (
          <Alert tone="danger">{viewError}</Alert>
        ) : (
          view && (
            <>
              <RoomStatusGrid view={view} />
              <BookedList view={view} />
            </>
          )
        )}
      </Card>

      <Card className="mt-6 space-y-4">
        <CardTitle>Blocked dates</CardTitle>
        <RoomBlocks
          hotelId={hotel.id}
          roomId={room.id}
          blocks={groupBlocks(nights)}
          today={today}
          windowLabel={
            <>
              <DateOnly value={window.from} /> and <DateOnly value={window.to} />
            </>
          }
        />
      </Card>
    </PageContainer>
  );
}
