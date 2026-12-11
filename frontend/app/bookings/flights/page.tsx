// Owner: Member 4. FLT-25, GEN-11: the traveller's flight bookings, grouped Upcoming / Past / Cancelled, plus
// expired holds. SSR: private data read with the user's cookies on every request; the tab and page live in
// the URL (?group=past&page=2), so the list is shareable and needs no client JS.
import type { Metadata } from 'next';
import { ButtonLink } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';
import { loadAirportZones } from '@/components/flight-bookings/airport-zones';
import { FlightBookingCard } from '@/components/flight-bookings/flight-booking-card';
import {
  BOOKING_LIST_PATH,
  BOOKING_LIST_TABS,
  EMPTY_STATES,
  bookingListQuery,
  bookingListTabHref,
  readBookingListTab,
  type FlightBookingListItem,
} from '@/components/flight-bookings/booking-list-utils';

export const metadata: Metadata = { title: 'My flight bookings' };

export default async function FlightBookingsPage({ searchParams }: PageProps<'/bookings/flights'>) {
  // Travellers only: guests go to /login?returnTo=..., admins and moderators to /forbidden.
  await requireRole('USER');

  const params = await searchParams;
  const tab = readBookingListTab(params.group);
  const { page } = readListParams(params);
  const [data, zones] = await Promise.all([
    serverFetch<Paginated<FlightBookingListItem>>('/flight-bookings', { query: bookingListQuery(tab, page) }),
    loadAirportZones(),
  ]);
  const empty = EMPTY_STATES[tab];

  return (
    <PageContainer>
      <PageHeader
        title="My flight bookings"
        description="Your trips, grouped by status. Times are in each airport's local time."
        actions={<ButtonLink href="/flights" variant="secondary">Search flights</ButtonLink>}
      />
      <TabLinks
        label="Flight booking groups"
        className="mb-5"
        items={BOOKING_LIST_TABS.map((item) => ({ href: bookingListTabHref(item.tab), label: item.label, active: item.tab === tab }))}
      />

      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState
            title="No bookings on this page"
            description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`}
            action={<ButtonLink href={bookingListTabHref(tab)} variant="secondary">Go to the first page</ButtonLink>}
          />
        ) : (
          <EmptyState
            title={empty.title}
            description={empty.description}
            action={tab === 'upcoming' ? <ButtonLink href="/flights">Search flights</ButtonLink> : undefined}
          />
        )
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">
            {data.total} booking{data.total === 1 ? '' : 's'}
          </p>
          <ul className="grid gap-4 md:grid-cols-2">
            {data.items.map((booking) => (
              <li key={booking.id}>
                <FlightBookingCard booking={booking} zones={zones} />
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname={BOOKING_LIST_PATH} searchParams={params} label="Booking pages" />
        </>
      )}
    </PageContainer>
  );
}
