// Owner: Member 7. ITN-03: private, paginated list of the signed-in traveller's itineraries (SSR).
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DateOnly } from '@/components/ui/format';
import { Badge } from '@/components/ui/badge';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';
import { serverFetch } from '@/lib/api/server-fetch';
import { readItineraryListParams } from '@/components/itineraries/list-utils';
import type { ItineraryListItem } from '@/components/itineraries/types';
import { cityLabel } from '@/components/itineraries/city-names';
import { getItineraryCityNames } from '@/components/itineraries/city-names.server';

export default async function ItinerariesPage({ searchParams }: PageProps<'/itineraries'>) {
  await requireRole('USER');
  const params = await searchParams;
  const list = readItineraryListParams(params);
  const data = await serverFetch<Paginated<ItineraryListItem>>('/itineraries', { query: { ...list, limit: 10 } });
  const cityNames = await getItineraryCityNames(
    [...new Set(data.items.flatMap((item) => item.countries))],
    [...new Set(data.items.flatMap((item) => item.cityIds))],
  );

  return (
    <PageContainer>
      <PageHeader
        title="My itineraries"
        description="Plan a trip day by day, keep its budget together, and choose when to share it."
        actions={<ButtonLink href="/itineraries/new">Create itinerary</ButtonLink>}
      />
      {data.items.length === 0 ? (
        <EmptyState
          title="Your trip plans start here"
          description="Create an itinerary to add destinations, days, activities and a budget."
          action={<ButtonLink href="/itineraries/new">Create your first itinerary</ButtonLink>}
        />
      ) : (
        <>
          <ul className="space-y-4">
            {data.items.map((item) => (
              <li key={item.id}>
                <Card>
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-2">
                      <h2 className="text-lg font-semibold">
                        <Link className="hover:underline" href={`/itineraries/${item.id}`}>{item.title}</Link>
                      </h2>
                      <p className="text-sm text-muted">
                        Starts <DateOnly value={item.startDate} /> · {item.dayCount} {item.dayCount === 1 ? 'day' : 'days'}
                      </p>
                      <p className="text-sm text-muted">
                        {item.countries.join(' · ')}{item.cityIds.length ? ` · ${item.cityIds.map((cityId) => cityLabel(cityNames, cityId)).join(' → ')}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <Badge tone={item.visibility === 'PUBLIC' ? 'success' : 'neutral'}>{item.visibility.toLowerCase()}</Badge>
                      <ButtonLink href={`/itineraries/${item.id}`} variant="secondary">Open plan</ButtonLink>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname="/itineraries" searchParams={params} label="Itinerary pages" />
        </>
      )}
    </PageContainer>
  );
}
