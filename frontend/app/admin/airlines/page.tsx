// Owner: Member 3. FLT-01: the administrator's airlines: create one, search, filter by active or inactive, and
// deactivate or reactivate with a confirmation. SSR: admin data that changes whenever an airline is created or toggled,
// read with the admin's cookies on every request (never cached). The filter, the search and the page live in the URL.
// Deactivating reuses Member 2's ProviderAction (PATCH /admin/providers/airline/:id/deactivate).
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProviderAction } from '@/components/accounts/admin/provider-action';
import {
  ACTIVE_TABS,
  ADMIN_AIRLINES_PATH,
  activeQuery,
  adminAirlinesHref,
  adminAirlinesParams,
  readActiveFilter,
  readAirlineSearch,
  type AdminAirline,
} from '@/components/airline/airline-admin-utils';
import { flightsListState } from '@/components/airline/airline-utils';
import { AirlineLogo } from '@/components/airline/airline-logo';
import { CreateAirlineForm } from '@/components/airline/create-airline-form';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { firstParam, readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Airlines' };

export default async function AdminAirlinesPage({ searchParams }: PageProps<'/admin/airlines'>) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const { page } = readListParams(params);
  const status = readActiveFilter(firstParam(params.status));
  const search = readAirlineSearch(firstParam(params.search));

  let data: Paginated<AdminAirline> | undefined;
  let message = '';
  try {
    data = await serverFetch<Paginated<AdminAirline>>('/airlines', {
      query: { page, limit: 20, search, isActive: activeQuery(status) },
    });
  } catch (error) {
    if (!isApiError(error)) throw error; // error.tsx
    message = errorMessage(error);
  }
  const state = data ? flightsListState(data, !!status || !!search) : undefined;

  return (
    <PageContainer>
      <PageHeader title="Airlines" description="Create airlines and switch them on or off. Moderators are assigned under New moderator." />

      <Card className="mb-8 space-y-4">
        <CardTitle>New airline</CardTitle>
        <CreateAirlineForm />
      </Card>

      <TabLinks
        label="Airline status"
        className="mb-4"
        items={ACTIVE_TABS.map((tab) => ({
          href: adminAirlinesHref({ status: tab.status, search }),
          label: tab.label,
          active: tab.status === status,
        }))}
      />

      <form method="get" action={ADMIN_AIRLINES_PATH} className="mb-5 flex flex-col gap-2 sm:flex-row">
        {status && <input type="hidden" name="status" value={status} />}
        <label htmlFor="airline-search" className="sr-only">
          Airline name or code
        </label>
        <Input id="airline-search" name="search" defaultValue={search} maxLength={100} placeholder="Name or code" className="sm:max-w-xs" />
        <Button type="submit" variant="secondary">
          Search
        </Button>
        {search && (
          <ButtonLink href={adminAirlinesHref({ status })} variant="ghost">
            Clear search
          </ButtonLink>
        )}
      </form>

      {message && <ErrorState title="We couldn't load the airlines" message={message} />}
      {data && state === 'empty' && <EmptyState title="No airlines yet" description="Create the first one with the form above." />}
      {data && state === 'no-match' && (
        <EmptyState
          title="No airlines match"
          description="Try another status or search."
          action={
            <Link href={ADMIN_AIRLINES_PATH} className="text-primary underline">
              Show all airlines
            </Link>
          }
        />
      )}
      {data && state === 'past-the-end' && (
        <EmptyState
          title="No airlines on this page"
          description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`}
          action={
            <Link href={adminAirlinesHref({ status, search })} className="text-primary underline">
              Go to the first page
            </Link>
          }
        />
      )}
      {data && state === 'rows' && (
        <>
          <p className="mb-3 text-sm text-muted">
            {data.total} airline{data.total === 1 ? '' : 's'}
          </p>
          <ul className="space-y-3">
            {data.items.map((airline) => (
              <li key={airline.id}>
                <Card className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-4">
                    {airline.logo ? <AirlineLogo logo={airline.logo} name={airline.name} /> : null}
                    <div className="min-w-0">
                      <p className="font-semibold">{airline.name}</p>
                      <p className="text-sm text-muted">
                        Code {airline.code}{' '}
                        <Badge tone={airline.isActive ? 'success' : 'danger'}>{airline.isActive ? 'Active' : 'Inactive'}</Badge>
                      </p>
                    </div>
                  </div>
                  <ProviderAction kind="airline" provider={{ id: airline.id, name: airline.name, isActive: airline.isActive }} />
                </Card>
              </li>
            ))}
          </ul>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            pathname={ADMIN_AIRLINES_PATH}
            searchParams={adminAirlinesParams({ status, search })}
            label="Airline pages"
          />
        </>
      )}
    </PageContainer>
  );
}
