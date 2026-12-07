// Owner: Member 5. HTL-01, ACC-15: the administrator's hotels: create one, find hotels by name, country and city,
// see active and deactivated ones, and deactivate or reactivate one with a confirmation.
// SSR: admin data that changes whenever a hotel is created, edited by its moderator or switched off, so it is read
// with the admin's cookies on every request (never cached). The status tab, the filters, the sort and the page live in
// the URL. Deactivating reuses Member 2's ProviderAction (PATCH /api/admin/providers/hotel/:id/deactivate).
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProviderAction } from '@/components/accounts/admin/provider-action';
import {
  ADMIN_HOTELS_PATH,
  HOTEL_STATUS_TABS,
  adminHotelsHref,
  adminHotelsParams,
  adminHotelsQuery,
  hotelListState,
  isFiltered,
  readAdminHotelFilters,
  type AdminHotel,
} from '@/components/hotels/admin/admin-hotels';
import { HotelFilters } from '@/components/hotels/admin/hotel-filters';
import { HotelPhoto, RatingSummary, Stars } from '@/components/hotels/hotel-bits';
import { CreateHotelForm } from '@/components/hotels/manage/hotel-profile-form';
import { cityName, countryName } from '@/components/hotels/place';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Hotels' };

/** "Cairo, Egypt" (the codes when the reference lists can't be read). */
async function placeOf(hotel: AdminHotel): Promise<string> {
  const [city, country] = await Promise.all([cityName(hotel.cityId), countryName(hotel.countryCode)]);
  return `${city ?? hotel.cityId}, ${country ?? hotel.countryCode}`;
}

export default async function AdminHotelsPage({ searchParams }: PageProps<'/admin/hotels'>) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const { page } = readListParams(params);
  const filters = readAdminHotelFilters(params);

  let data: Paginated<AdminHotel> | undefined;
  let message = '';
  try {
    data = await serverFetch<Paginated<AdminHotel>>('/hotels', { query: adminHotelsQuery(filters, page) });
  } catch (error) {
    if (!isApiError(error)) throw error; // error.tsx
    message = errorMessage(error);
  }
  const state = data ? hotelListState(data, isFiltered(filters)) : undefined;
  const places = data ? await Promise.all(data.items.map(placeOf)) : [];

  return (
    <PageContainer>
      <PageHeader
        title="Hotels"
        description="Create hotels and switch them on or off. Each hotel's moderator is assigned under New moderator and then manages its profile, rooms and dates."
      />

      <details className="group mb-8 rounded-lg border border-border bg-surface" open={data?.total === 0 && !isFiltered(filters)}>
        <summary className="cursor-pointer list-none rounded-lg px-5 py-4 font-semibold marker:hidden hover:bg-slate-50 [&::-webkit-details-marker]:hidden focus-visible:outline-2 focus-visible:outline-primary">
          <span aria-hidden="true" className="mr-2 inline-block transition-transform group-open:rotate-90">
            ›
          </span>
          <span>New hotel</span>
        </summary>
        <div className="border-t border-border px-5 py-5">
          <p className="mb-4 text-sm text-muted">
            Check-in and check-out start at 14:00 and 12:00 with no refund tiers; the hotel&apos;s moderator sets the
            policies, rooms and dates.
          </p>
          <CreateHotelForm />
        </div>
      </details>

      <TabLinks
        label="Hotel status"
        className="mb-4"
        items={HOTEL_STATUS_TABS.map((tab) => ({
          href: adminHotelsHref({ ...filters, status: tab.status }),
          label: tab.label,
          active: tab.status === filters.status,
        }))}
      />

      {/* The key resets the form's boxes when the URL changes (a tab, Clear filters, the browser's Back). */}
      <HotelFilters key={adminHotelsHref(filters)} filters={filters} />

      {message && <ErrorState title="We couldn't load the hotels" message={message} />}
      {data && state === 'empty' && <EmptyState title="No hotels yet" description="Create the first one with New hotel above." />}
      {data && state === 'no-match' && (
        <EmptyState
          title="No hotels match"
          description="Try another status, name or place."
          action={
            <Link href={ADMIN_HOTELS_PATH} className="text-primary underline">
              Show all hotels
            </Link>
          }
        />
      )}
      {data && state === 'past-the-end' && (
        <EmptyState
          title="No hotels on this page"
          description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`}
          action={
            <Link href={adminHotelsHref(filters)} className="text-primary underline">
              Go to the first page
            </Link>
          }
        />
      )}
      {data && state === 'rows' && (
        <>
          <p className="mb-3 text-sm text-muted" aria-live="polite">
            {data.total} hotel{data.total === 1 ? '' : 's'}
          </p>
          <ul className="space-y-3" aria-label="Hotels">
            {data.items.map((hotel, index) => (
              <li key={hotel.id}>
                <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <HotelPhoto url={hotel.imageUrl} alt="" className="h-24 w-full shrink-0 rounded-md sm:w-32" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold break-words">{hotel.name}</h2>
                      <Badge tone={hotel.isActive ? 'success' : 'danger'}>{hotel.isActive ? 'Active' : 'Inactive'}</Badge>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted">
                      <Stars count={hotel.starClass} />
                      <span>{places[index]}</span>
                    </p>
                    <p className="text-sm break-words text-muted">{hotel.address}</p>
                    <RatingSummary ratingAvg={hotel.ratingAvg} ratingCount={hotel.ratingCount} />
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <ButtonLink href={`/hotels/${hotel.id}`} variant="ghost">
                      View page<span className="sr-only"> of {hotel.name}</span>
                    </ButtonLink>
                    <ProviderAction kind="hotel" provider={{ id: hotel.id, name: hotel.name, isActive: hotel.isActive }} />
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination
            page={data.page}
            totalPages={data.totalPages}
            pathname={ADMIN_HOTELS_PATH}
            searchParams={adminHotelsParams(filters)}
            label="Hotel pages"
          />
        </>
      )}
    </PageContainer>
  );
}
