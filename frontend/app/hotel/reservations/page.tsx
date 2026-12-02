// Owner: Member 6. HTL-22: the hotel moderator's view of their hotel's reservations (guest, dates, status).
// SSR: private data that changes with every booking, read with the moderator's cookies on each request. The
// hotel is the ONE hotel assigned to the moderator's account (requireModerator), never taken from the URL; the
// backend checks the assignment again and refuses any other hotel (403). The page number lives in the URL.
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { DateOnly, Money } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import type { ReservationListItem } from '@/components/hotel-bookings/reservation-card';
import { MODERATOR_RESERVATIONS_PATH, guestsText, statusBadge } from '@/components/hotel-bookings/reservation-utils';
import { errorMessage } from '@/lib/api/errors';
import { readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Reservations' };

interface ModeratorReservation extends ReservationListItem {
  guestName: string | null;
  rooms: { roomName: string; adults: number; childrenAges: number[] }[];
}

export default async function HotelModeratorReservationsPage({ searchParams }: PageProps<'/hotel/reservations'>) {
  const { providerId } = await requireModerator('HOTEL');
  const params = await searchParams;
  const { page } = readListParams(params);

  let data: Paginated<ModeratorReservation>;
  try {
    data = await serverFetch<Paginated<ModeratorReservation>>(`/hotels/${providerId}/reservations`, { query: { page } });
  } catch (error) {
    return (
      <PageContainer>
        <PageHeader title="Reservations" />
        <ErrorState title="We couldn't load your hotel's reservations" message={errorMessage(error)} />
      </PageContainer>
    );
  }
  const hotelName = data.items[0]?.hotelName;

  return (
    <PageContainer>
      <PageHeader
        title="Reservations"
        description={hotelName ? `Every reservation at ${hotelName}, by check-in date.` : 'Every reservation at your hotel, by check-in date.'}
      />
      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState title="No reservations on this page" action={<Link href={MODERATOR_RESERVATIONS_PATH} className="text-primary underline">Go to the first page</Link>} />
        ) : (
          <EmptyState title="No reservations yet" description="Reservations for your hotel appear here as soon as a traveller holds a room." />
        )
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{data.total} reservation{data.total === 1 ? '' : 's'}</p>
          <ul className="space-y-3">
            {data.items.map((booking) => {
              const badge = statusBadge(booking.status);
              return (
                <li key={booking.id}>
                  <Card className="grid gap-3 md:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] md:items-start">
                    <div className="min-w-0">
                      <p className="font-semibold">{booking.guestName ?? 'Unknown guest'}</p>
                      <p className="font-mono text-sm text-muted">{booking.reference ?? 'Not paid yet'}</p>
                    </div>
                    <div className="min-w-0 text-sm">
                      <p>
                        <DateOnly value={booking.checkIn.slice(0, 10)} /> → <DateOnly value={booking.checkOut.slice(0, 10)} />
                        <span className="text-muted"> · {booking.nights} night{booking.nights === 1 ? '' : 's'}</span>
                      </p>
                      <ul className="mt-1 text-muted">
                        {booking.rooms.map((room, i) => (
                          <li key={i}>
                            <span className="text-foreground">{room.roomName}</span>: {guestsText(room.adults, room.childrenAges)}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex items-center justify-between gap-3 md:flex-col md:items-end">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <span className="text-sm font-medium"><Money amount={booking.total} currency={booking.currency} /></span>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname={MODERATOR_RESERVATIONS_PATH} searchParams={params} label="Reservation pages" />
        </>
      )}
    </PageContainer>
  );
}
