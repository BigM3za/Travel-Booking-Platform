// Owner: Member 4. FLT-29: the airline moderator's view of one flight: its bookings, the seats left per cabin and
// the CSV passenger list. SSR: passenger data is private and changes with every booking and cancellation, so it
// is read with the moderator's cookies on each request; the sort and page live in the URL. The backend checks
// that the flight belongs to the moderator's ONE airline; only the CSV link is a client island.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LocalTime } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { readListParams } from '@/lib/api/pagination';
import { publicFetch } from '@/lib/api/public-fetch';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireModerator } from '@/lib/auth/current-user';
import type { FlightDetails } from '@/components/flight-bookings/booking-utils';
import { ExportPassengersLink } from '@/components/flight-bookings/export-passengers-link';
import { ModeratorBookingsTable, SeatsRemaining } from '@/components/flight-bookings/moderator-bookings-table';
import {
  MODERATOR_SORTS,
  flightStatusBadge,
  moderatorBookingsPath,
  moderatorErrorOutcome,
  moderatorListParams,
  moderatorListState,
  moderatorSortHref,
  passengerExportHref,
  readFlightId,
  readModeratorSort,
  type ModeratorBookingsPage,
} from '@/components/flight-bookings/moderator-bookings-utils';

export const metadata: Metadata = { title: 'Flight bookings' };

export default async function AirlineFlightBookingsPage({ params, searchParams }: PageProps<'/airline/flights/[id]/bookings'>) {
  // Airline moderators only: guests go to /login?returnTo=..., other roles to /forbidden.
  await requireModerator('AIRLINE');

  const flightId = readFlightId((await params).id);
  if (!flightId) notFound(); // the backend would answer 400
  const path = moderatorBookingsPath(flightId);

  const listParams = readListParams(await searchParams);
  const sort = readModeratorSort(listParams.sort);

  // The bookings response has no flight number or route. The public flight details only feed the title, so the
  // page still works without them.
  const flightRequest = publicFetch<FlightDetails>(`/flights/${flightId}`).catch(() => null);
  let data: ModeratorBookingsPage;
  try {
    data = await serverFetch<ModeratorBookingsPage>(`/flights/${flightId}/bookings`, { query: { page: listParams.page, sort } });
  } catch (error) {
    const outcome = moderatorErrorOutcome(error);
    if (outcome.kind === 'not-found') notFound();
    if (outcome.kind === 'unexpected') throw error; // error.tsx
    return (
      <PageContainer>
        <PageHeader title="Flight bookings" />
        <ErrorState title="You can't see this flight's bookings" message={outcome.message} retry={false} />
      </PageContainer>
    );
  }
  const flight = await flightRequest;
  const flightBadge = flightStatusBadge(flight?.status);
  const state = moderatorListState(data);

  return (
    <PageContainer>
      <PageHeader
        title={flight ? `Bookings for ${flight.flightNumber}` : 'Flight bookings'}
        description={
          flight ? (
            <>
              {flight.departure.airport.code} → {flight.arrival.airport.code} · departs{' '}
              <LocalTime value={flight.departure.at} timeZone={flight.departure.airport.timezone} />{' '}
              {flightBadge && <Badge tone={flightBadge.tone}>{flightBadge.label}</Badge>}
            </>
          ) : (
            'Confirmed, completed and cancelled bookings for this flight.'
          )
        }
        actions={<ExportPassengersLink href={passengerExportHref(flightId)} returnTo={path} />}
      />

      <div className="space-y-6">
        <SeatsRemaining cabins={data.seatsRemaining} />

        <section aria-labelledby="bookings-heading">
          <h2 id="bookings-heading" className="text-lg font-semibold">
            Bookings
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            {data.total} confirmed, completed or cancelled booking{data.total === 1 ? '' : 's'}. The CSV lists the passengers of all of
            them, not only this page.
          </p>

          {state === 'empty' && (
            <EmptyState title="No bookings yet" description="A booking appears here once the traveller has paid for it." />
          )}
          {state === 'past-the-end' && (
            <EmptyState
              title="No bookings on this page"
              description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`}
              action={
                <ButtonLink href={moderatorSortHref(flightId, sort)} variant="secondary">
                  Go to the first page
                </ButtonLink>
              }
            />
          )}
          {state === 'rows' && (
            <>
              <TabLinks
                label="Sort bookings by"
                className="mb-4"
                items={MODERATOR_SORTS.map((option) => ({
                  href: moderatorSortHref(flightId, option.sort),
                  label: option.label,
                  active: option.sort === sort,
                }))}
              />
              <ModeratorBookingsTable items={data.items} />
              <Pagination
                page={data.page}
                totalPages={data.totalPages}
                pathname={path}
                searchParams={moderatorListParams(sort)}
                label="Booking pages"
              />
            </>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
