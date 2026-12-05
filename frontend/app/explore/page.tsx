// Owner: Member 7. ITN-21: public, URL-driven itinerary search (SSR).
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { DateOnly } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { Pagination } from '@/components/ui/pagination';
import { publicFetch } from '@/lib/api/public-fetch';
import type { Paginated } from '@/lib/api/types';
import { getItineraryCityNames } from '@/components/itineraries/city-names.server';
import { cityLabel } from '@/components/itineraries/city-names';
import { ExploreSearchForm } from '@/components/itineraries/explore-search-form';
import { hasExploreFilters, readExploreState } from '@/components/itineraries/explore-utils';
import type { PublicItineraryListItem } from '@/components/itineraries/public-types';

export async function generateMetadata({ searchParams }: PageProps<'/explore'>): Promise<Metadata> {
  const state = readExploreState(await searchParams);
  return {
    title: state.q ? `Explore itineraries: ${state.q}` : 'Explore public itineraries',
    description: 'Find public trip plans by keyword, destination and trip length. Browse day-by-day itineraries shared by travellers.',
  };
}

export default async function ExplorePage({ searchParams }: PageProps<'/explore'>) {
  const params = await searchParams;
  const state = readExploreState(params);
  const data = await publicFetch<Paginated<PublicItineraryListItem>>('/itineraries/public/search', {
    query: { q: state.q, country: state.country, city: state.city, minDays: state.minDays, maxDays: state.maxDays, page: state.page },
  });
  const cities = await getItineraryCityNames(
    [...new Set(data.items.flatMap((item) => item.countries))],
    [...new Set(data.items.flatMap((item) => item.cityIds))],
  );
  const filtered = hasExploreFilters(state);

  return (
    <PageContainer>
      <PageHeader title="Explore itineraries" description="Discover public trip plans shared by travellers." />
      <ExploreSearchForm state={state} />
      <p className="mb-4 text-sm text-muted">{data.total} {data.total === 1 ? 'itinerary' : 'itineraries'}{filtered ? ' match your search' : ' available'}</p>
      {data.items.length === 0 ? (
        <EmptyState title={filtered ? 'No matching itineraries' : 'No public itineraries yet'} description={filtered ? 'Try another keyword, destination or trip length.' : 'When travellers share their plans, you can discover them here.'} />
      ) : (
        <>
          <ul className="grid gap-4 md:grid-cols-2">
            {data.items.map((item) => (
              <li key={item.id}>
                <Card className="h-full">
                  <h2 className="text-lg font-semibold"><Link href={`/explore/${item.id}`} className="hover:underline">{item.title}</Link></h2>
                  <p className="mt-2 text-sm text-muted">By {item.author.name}</p>
                  <p className="mt-2 text-sm text-muted">Starts <DateOnly value={item.startDate} /> · {item.dayCount} {item.dayCount === 1 ? 'day' : 'days'}</p>
                  <p className="mt-2 text-sm text-muted">{item.countries.join(' · ')}{item.cityIds.length ? ` · ${item.cityIds.map((id) => cityLabel(cities, id)).join(' → ')}` : ''}</p>
                  <Link href={`/explore/${item.id}`} className="mt-4 inline-flex font-medium text-primary hover:underline">View itinerary <span aria-hidden="true">→</span></Link>
                </Card>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname="/explore" searchParams={params} label="Itinerary pages" />
        </>
      )}
    </PageContainer>
  );
}
