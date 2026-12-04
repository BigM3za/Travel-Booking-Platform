// Owner: Member 7. ITN-05/07/08/10/12/14/16/18/20/25/26: private itinerary editor (SSR + client actions).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { requireRole } from '@/lib/auth/current-user';
import { isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import { ItineraryEditor } from '@/components/itineraries/editor';
import { ItineraryTravelSearch } from '@/components/itineraries/travel-search';
import type { Itinerary, ItineraryBudgetSummary } from '@/components/itineraries/types';
import { getItineraryCityNames } from '@/components/itineraries/city-names.server';

export const metadata: Metadata = { title: 'Edit itinerary', description: 'Edit your itinerary, schedule, transport and budget.' };

export default async function EditItineraryPage({ params, searchParams }: PageProps<'/itineraries/[id]/edit'>) {
  await requireRole('USER');
  const [{ id }, query] = await Promise.all([params, searchParams]);
  let itinerary: Itinerary;
  try {
    itinerary = await serverFetch<Itinerary>(`/itineraries/${id}`);
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound();
    throw error;
  }

  let summary: ItineraryBudgetSummary;
  try {
    summary = await serverFetch<ItineraryBudgetSummary>(`/itineraries/${id}/budget-summary`);
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound();
    throw error;
  }
  const cityIds = [
    ...itinerary.days.map((day) => day.cityId),
    ...itinerary.cityGroups.map((group) => group.cityId),
    ...summary.cityGroups.map((group) => group.cityId),
    ...itinerary.transportCosts.flatMap((cost) => [cost.fromCityId, cost.toCityId]),
  ];
  const cityNames = await getItineraryCityNames(itinerary.countries, cityIds);

  return (
    <PageContainer>
      <PageHeader title={`Edit ${itinerary.title}`} description="Changes are saved to your private itinerary. Day numbers, dates, and city groups come from the backend." actions={<ButtonLink href={`/itineraries/${id}`} variant="secondary">View itinerary</ButtonLink>} />
      <div className="space-y-8">
        <ItineraryEditor key={`${itinerary.id}-${itinerary.updatedAt}`} initial={itinerary} initialSummary={summary} initialCityNames={cityNames} />
        <section aria-labelledby="travel-search-heading" className="space-y-4">
          <div><h2 id="travel-search-heading" className="text-xl font-semibold">Plan travel and stays</h2><p className="mt-1 text-sm text-muted">Search hotels for a consecutive city stay or flights to the first day’s city.</p></div>
          <ItineraryTravelSearch itinerary={itinerary} params={query} cityNames={cityNames} />
        </section>
      </div>
    </PageContainer>
  );
}
