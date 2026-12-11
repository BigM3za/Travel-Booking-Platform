// Owner: Member 3. FLT-30: the airline moderator's flights, any status, with local times and seats left. SSR: private data
// that changes with every booking, read with the moderator's cookies on each request (never cached). The status tab, the
// flight-number search and the page live in the URL, so the list is shareable and everything is a plain link or a GET form.
// The airline is the moderator's ONE airline (requireModerator); the backend checks the assignment again.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AIRLINE_FLIGHTS_PATH,
  STATUS_TABS,
  cabinSummary,
  flightStatusBadge,
  flightsHref,
  flightsListParams,
  flightsListState,
  readFlightSearch,
  readFlightStatus,
  type AirlineFlightsPage,
} from '@/components/airline/airline-utils';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LocalTime, Money } from '@/components/ui/format';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { errorMessage } from '@/lib/api/errors';
import { firstParam, readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'My flights' };

export default async function AirlineFlightsPage({ searchParams }: PageProps<'/airline/flights'>) {
  const { providerId } = await requireModerator('AIRLINE');
  const params = await searchParams;
  const { page } = readListParams(params);
  const status = readFlightStatus(firstParam(params.status));
  const search = readFlightSearch(firstParam(params.search));

  let data: AirlineFlightsPage;
  try {
    data = await serverFetch<AirlineFlightsPage>(`/airlines/${providerId}/flights`, { query: { page, status, search } });
  } catch (error) {
    return (
      <PageContainer>
        <PageHeader title="My flights" />
        <ErrorState title="We couldn't load your flights" message={errorMessage(error)} />
      </PageContainer>
    );
  }
  const state = flightsListState(data, !!status || !!search);

  return (
    <PageContainer>
      <PageHeader
        title="My flights"
        description="Every flight of your airline, with its local times and seats left."
        actions={<ButtonLink href="/airline/flights/new">New flight</ButtonLink>}
      />

      <TabLinks
        label="Flight status"
        className="mb-4"
        items={STATUS_TABS.map((tab) => ({
          href: flightsHref({ status: tab.status, search }),
          label: tab.label,
          active: tab.status === status,
        }))}
      />

      <form method="get" action={AIRLINE_FLIGHTS_PATH} className="mb-5 flex flex-col gap-2 sm:flex-row">
        {status && <input type="hidden" name="status" value={status.toLowerCase()} />}
        <label htmlFor="flight-search" className="sr-only">
          Flight number
        </label>
        <Input id="flight-search" name="search" defaultValue={search} maxLength={8} placeholder="Flight number, e.g. MS7" className="sm:max-w-xs" />
        <Button type="submit" variant="secondary">
          Search
        </Button>
        {search && (
          <ButtonLink href={flightsHref({ status })} variant="ghost">
            Clear search
          </ButtonLink>
        )}
      </form>

      {state === 'empty' && <EmptyState
          title="No flights yet"
          description="Flights you create for your airline appear here."
          action={<ButtonLink href="/airline/flights/new">Create your first flight</ButtonLink>}
        />}
      {state === 'no-match' && (
        <EmptyState
          title="No flights match"
          description="Try another status or flight number."
          action={
            <Link href={AIRLINE_FLIGHTS_PATH} className="text-primary underline">
              Show all flights
            </Link>
          }
        />
      )}
      {state === 'past-the-end' && (
        <EmptyState
          title="No flights on this page"
          description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`}
          action={
            <Link href={flightsHref({ status, search })} className="text-primary underline">
              Go to the first page
            </Link>
          }
        />
      )}
      {state === 'rows' && (
        <>
          <p className="mb-3 text-sm text-muted">
            {data.total} flight{data.total === 1 ? '' : 's'}
          </p>
          <ul className="space-y-3">
            {data.items.map((flight) => {
              const badge = flightStatusBadge(flight.status);
              return (
                <li key={flight.id}>
                  <Card className="grid gap-3 md:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] md:items-start">
                    <div className="flex items-center justify-between gap-3 md:block">
                      <p className="font-semibold">{flight.flightNumber}</p>
                      <Badge tone={badge.tone} className="md:mt-1">
                        {badge.label}
                      </Badge>
                    </div>
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">
                        {flight.departureAirport} → {flight.arrivalAirport}
                      </p>
                      <p>
                        <span className="text-muted">Departs </span>
                        <LocalTime value={flight.departureAt} timeZone={flight.departureTimezone} />
                      </p>
                      <p>
                        <span className="text-muted">Arrives </span>
                        <LocalTime value={flight.arrivalAt} timeZone={flight.arrivalTimezone} />
                      </p>
                      <ul className="mt-2 space-y-0.5 text-muted">
                        {flight.cabins.map((cabin) => (
                          <li key={cabin.id}>
                            {cabinSummary(cabin)} · <Money amount={cabin.price} currency={PLATFORM_CURRENCY} />
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <ButtonLink href={`/airline/flights/${flight.id}`} variant="secondary" size="sm">
                        {flight.status === 'SCHEDULED' ? 'Edit' : 'Details'}
                      </ButtonLink>
                      <ButtonLink href={`/airline/flights/${flight.id}/bookings`} variant="secondary" size="sm">
                        Bookings
                      </ButtonLink>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            pathname={AIRLINE_FLIGHTS_PATH}
            searchParams={flightsListParams({ status, search })}
            label="Flight pages"
          />
        </>
      )}
    </PageContainer>
  );
}
