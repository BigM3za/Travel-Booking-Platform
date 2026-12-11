// Owner: Member 7. ITN-03/ITN-09: private itinerary detail and backend-derived city groups (SSR).
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DateOnly, Money } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireRole } from '@/lib/auth/current-user';
import type { Itinerary } from '@/components/itineraries/types';
import { cityLabel } from '@/components/itineraries/city-names';
import { getItineraryCityNames } from '@/components/itineraries/city-names.server';

export default async function ItineraryPage({ params }: PageProps<'/itineraries/[id]'>) {
  await requireRole('USER');
  const { id } = await params;
  let itinerary: Itinerary;
  try {
    itinerary = await serverFetch<Itinerary>(`/itineraries/${id}`);
  } catch (error) {
    if (isApiError(error) && error.isNotFound) notFound();
    throw error;
  }

  const cityIds = [
    ...itinerary.days.map((day) => day.cityId),
    ...itinerary.cityGroups.map((group) => group.cityId),
    ...itinerary.transportCosts.flatMap((cost) => [cost.fromCityId, cost.toCityId]),
  ];
  const cityNames = await getItineraryCityNames(itinerary.countries, cityIds);

  return (
    <PageContainer>
      <PageHeader
        title={itinerary.title}
        description={<>{itinerary.countries.join(' · ')} · Starts <DateOnly value={itinerary.startDate} /> · {itinerary.dayCount} {itinerary.dayCount === 1 ? 'day' : 'days'}</>}
        actions={<ButtonLink href={`/itineraries/${id}/edit`}>Edit itinerary</ButtonLink>}
      />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge tone={itinerary.visibility === 'PUBLIC' ? 'success' : 'neutral'}>{itinerary.visibility.toLowerCase()}</Badge>
        {itinerary.clonedFrom && <p className="text-sm text-muted">Cloned from {itinerary.clonedFrom.authorName}: “{itinerary.clonedFrom.title}”</p>}
      </div>

      {itinerary.cityGroups.length > 0 && (
        <section aria-labelledby="city-groups" className="mb-8">
          <h2 id="city-groups" className="mb-3 text-lg font-semibold">Your route</h2>
          <ol className="flex flex-wrap gap-3">
            {itinerary.cityGroups.map((group, index) => (
              <li key={`${group.cityId}-${group.firstDay}`} className="rounded-lg border border-border bg-surface px-4 py-3">
                <p className="font-medium">{index + 1}. {cityLabel(cityNames, group.cityId)}</p>
                <p className="text-sm text-muted">Days {group.firstDay}–{group.lastDay} · <DateOnly value={group.startDate} /> to <DateOnly value={group.endDate} /></p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {itinerary.days.length === 0 ? (
        <EmptyState title="No days added yet" description="Add the first city and day from the editor." action={<ButtonLink href={`/itineraries/${id}/edit`}>Open editor</ButtonLink>} />
      ) : (
        <ol className="space-y-4">
          {itinerary.days.map((day) => (
            <li key={day.id}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle>Day {day.dayNumber} · {cityLabel(cityNames, day.cityId)}</CardTitle>
                    <p className="mt-1 text-sm text-muted"><DateOnly value={day.date} /></p>
                  </div>
                  <ButtonLink href={`/itineraries/${id}/edit#day-${day.id}`} variant="secondary" size="sm">Edit this day</ButtonLink>
                </div>
                {day.notes && <p className="mt-4 whitespace-pre-wrap text-sm">{day.notes}</p>}
                {day.activities.length > 0 ? (
                  <ul className="mt-4 space-y-3">
                    {day.activities.map((activity) => (
                      <li key={activity.id} className="rounded-md bg-surface p-3">
                        <p className="font-medium">{activity.time ? `${activity.time} · ` : ''}{activity.name}</p>
                        {activity.description && <p className="mt-1 text-sm text-muted">{activity.description}</p>}
                        {activity.cost && <p className="mt-1 text-sm"><Money amount={activity.cost.amount} currency={activity.cost.currency} /></p>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="mt-4 text-sm text-muted">No activities planned for this day.</p>}
              </Card>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-6"><Link className="text-sm font-medium text-primary hover:underline" href={`/itineraries/${id}/edit`}>Open the full editor →</Link></p>
    </PageContainer>
  );
}
