// Owner: Member 5. HTL-08: every room of the hotel night by night for the chosen dates (at most 62 nights): Available,
// Booked (with the reservation reference) or Blocked. SSR: reservations change all the time, so the view is read with
// the moderator's cookies on every request; the dates and room live in the URL (?from=&to=&roomId=), so a view can be
// reloaded or shared with a colleague who manages the same hotel.
import type { Metadata } from 'next';
import { hotelToday, loadMyHotel } from '@/components/hotels/manage/load-hotel';
import { readStatusWindow, shiftWindow, statusWindowHref } from '@/components/hotels/manage/manage-utils';
import { BookedList, RoomStatusGrid, StatusLegend } from '@/components/hotels/manage/room-status-grid';
import { StatusWindowForm } from '@/components/hotels/manage/status-window-form';
import type { HotelStatusView } from '@/components/hotels/types';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';

export const metadata: Metadata = { title: 'Room availability' };

export default async function HotelAvailabilityPage({ searchParams }: PageProps<'/hotel/availability'>) {
  const result = await loadMyHotel();
  const actions = (
    <ButtonLink href="/hotel" variant="secondary">
      Back to dashboard
    </ButtonLink>
  );
  if (!result.hotel) {
    return (
      <PageContainer>
        <PageHeader title="Room availability" actions={actions} />
        <ErrorState title="We couldn't load your hotel" message={result.message} />
      </PageContainer>
    );
  }
  const hotel = result.hotel;
  const today = await hotelToday(hotel.cityId);
  const window = readStatusWindow(await searchParams, today);
  const pathname = '/hotel/availability';

  let view: HotelStatusView | undefined;
  let viewError: string | undefined;
  if (hotel.rooms.length > 0) {
    try {
      view = await serverFetch<HotelStatusView>(`/hotels/${hotel.id}/availability`, {
        query: { from: window.from, to: window.to, roomId: window.roomId },
      });
    } catch (error) {
      if (!isApiError(error)) throw error;
      viewError = errorMessage(error);
    }
  }

  return (
    <PageContainer>
      <PageHeader
        title="Room availability"
        description={
          <>
            <DateOnly value={window.from} /> to <DateOnly value={window.to} /> (the night before is the last one shown).
          </>
        }
        actions={actions}
      />
      {hotel.rooms.length === 0 ? (
        <EmptyState
          title="No rooms yet"
          description="Add a room and its bookable dates to see it here."
          action={
            <ButtonLink href="/hotel/rooms" variant="secondary">
              Add a room
            </ButtonLink>
          }
        />
      ) : (
        <div className="space-y-6">
          <Card>
            <StatusWindowForm pathname={pathname} window={window} rooms={hotel.rooms.map((r) => ({ id: r.id, name: r.name }))} />
          </Card>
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
                <RoomStatusGrid view={view} roomHref={(roomId) => statusWindowHref(`/hotel/rooms/${roomId}`, { ...window, roomId: undefined })} />
                <Card className="space-y-2">
                  <CardTitle>Booked nights</CardTitle>
                  <BookedList view={view} />
                </Card>
              </>
            )
          )}
        </div>
      )}
    </PageContainer>
  );
}
