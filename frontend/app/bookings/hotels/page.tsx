// Owner: Member 6. HTL-20, GEN-11: the traveller's hotel reservations, grouped Upcoming / Past / Cancelled, plus
// expired holds. SSR: private data read with the user's cookies on every request (never cached); the tab and
// the page live in the URL (?group=past&page=2), so the list is shareable and needs no client JS.
import type { Metadata } from 'next';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { ReservationCard, type ReservationListItem } from '@/components/hotel-bookings/reservation-card';
import {
  EMPTY_STATES,
  RESERVATIONS_PATH,
  RESERVATION_TABS,
  readReservationTab,
  reservationListQuery,
  reservationTabHref,
} from '@/components/hotel-bookings/reservation-utils';
import { errorMessage } from '@/lib/api/errors';
import { readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'My hotel reservations' };

export default async function HotelReservationsPage({ searchParams }: PageProps<'/bookings/hotels'>) {
  // Travellers only: guests go to /login?returnTo=..., admins and moderators to /forbidden.
  await requireRole('USER');

  const params = await searchParams;
  const tab = readReservationTab(params.group);
  const { page } = readListParams(params);
  const header = (
    <PageHeader
      title="My hotel reservations"
      description="Your stays, grouped by status. Dates are the hotel's calendar dates."
      actions={<ButtonLink href="/hotels" variant="secondary">Find a hotel</ButtonLink>}
    />
  );
  const tabs = (
    <TabLinks
      label="Reservation groups"
      className="mb-5"
      items={RESERVATION_TABS.map((item) => ({ href: reservationTabHref(item.tab), label: item.label, active: item.tab === tab }))}
    />
  );

  let data: Paginated<ReservationListItem>;
  try {
    data = await serverFetch<Paginated<ReservationListItem>>('/hotel-bookings', { query: reservationListQuery(tab, page) });
  } catch (error) {
    return (
      <PageContainer>
        {header}
        {tabs}
        <ErrorState title="We couldn't load your reservations" message={errorMessage(error)} />
      </PageContainer>
    );
  }
  const empty = EMPTY_STATES[tab];
  const now = new Date().getTime(); // one instant for the whole list

  return (
    <PageContainer>
      {header}
      {tabs}
      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState
            title="No reservations on this page"
            description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`}
            action={<ButtonLink href={reservationTabHref(tab)} variant="secondary">Go to the first page</ButtonLink>}
          />
        ) : (
          <EmptyState
            title={empty.title}
            description={empty.description}
            action={tab === 'upcoming' ? <ButtonLink href="/hotels">Find a hotel</ButtonLink> : undefined}
          />
        )
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {data.total} reservation{data.total === 1 ? '' : 's'}
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {data.items.map((booking) => (
              <li key={booking.id}>
                <ReservationCard booking={booking} now={now} />
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname={RESERVATIONS_PATH} searchParams={params} label="Reservation pages" />
        </>
      )}
    </PageContainer>
  );
}
