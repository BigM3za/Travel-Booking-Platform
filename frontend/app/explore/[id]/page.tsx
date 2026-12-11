// Owner: Member 7. ITN-21: read-only public itinerary, author credit and clone.
//
// ISR (work plan; changed from uncached SSR by the Team Leader, A-701): a public itinerary is the same for every
// visitor, so it is rendered on its first visit, cached and refreshed at most every 60 seconds. It is read with
// publicFetch (no cookies), so the cached page never holds anyone's private view. Changes that must show at once
// drop the cached copy with revalidatePath: the owner making it private, editing or deleting it
// (revalidateItineraryPages), an admin hiding, unhiding or deleting it (revalidateBlogPages), and the owner
// deactivating their account (revalidatePagesThatAreGone). Private, hidden and deleted itineraries are 404 here.
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { PageContainer } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { DateOnly, Money } from '@/components/ui/format';
import { ReportButton } from '@/components/moderation/report-button';
import { cityLabel } from '@/components/itineraries/city-names';
import { getItineraryCityNames } from '@/components/itineraries/city-names.server';
import { CloneItineraryButton } from '@/components/itineraries/clone-itinerary-button';
import type { PublicItinerary } from '@/components/itineraries/public-types';
import { publicFetch } from '@/lib/api/public-fetch';

function isObjectId(value: string): boolean {
  return /^[a-f\d]{24}$/i.test(value);
}

// Must be a literal for Next.js.
export const revalidate = 60;

/** No itinerary is rendered at build time; each is rendered on its first visit, then cached (ISR). */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

/** One backend request per render, shared by the metadata and the page. */
const getPublicItinerary = cache(async (id: string): Promise<PublicItinerary> => {
  if (!isObjectId(id)) notFound();
  return publicFetch<PublicItinerary>(`/itineraries/public/${id}`, { revalidate, notFoundOn404: true });
});

export async function generateMetadata({ params }: PageProps<'/explore/[id]'>): Promise<Metadata> {
  const itinerary = await getPublicItinerary((await params).id);
  return {
    title: `${itinerary.title} | Public itinerary`,
    description: `${itinerary.dayCount}-day trip plan by ${itinerary.author.name}: ${itinerary.countries.join(', ')}. Explore the itinerary and its daily activities.`,
    authors: [{ name: itinerary.author.name, url: `/authors/${itinerary.author.id}` }],
    alternates: { canonical: `/explore/${itinerary.id}` },
    openGraph: { type: 'article', title: itinerary.title, description: `A ${itinerary.dayCount}-day itinerary shared by ${itinerary.author.name}.` },
  };
}

export default async function ExploreItineraryPage({ params }: PageProps<'/explore/[id]'>) {
  const itinerary = await getPublicItinerary((await params).id);
  const cityIds = [...new Set([
    ...itinerary.days.map((day) => day.cityId),
    ...itinerary.cityGroups.map((group) => group.cityId),
    ...itinerary.transportCosts.flatMap((cost) => [cost.fromCityId, cost.toCityId]),
  ])];
  const cities = await getItineraryCityNames(itinerary.countries, cityIds);

  return (
    <PageContainer width="default">
      <div className="mb-4"><ButtonLink href="/explore" variant="ghost" size="sm" className="-ml-3">← All itineraries</ButtonLink></div>
      <header className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{itinerary.title}</h1>
          <p className="mt-2 text-muted">Shared by <Link className="font-medium text-primary hover:underline" href={`/authors/${itinerary.author.id}`}>{itinerary.author.name}</Link></p>
          <p className="mt-2 text-sm text-muted">{itinerary.countries.join(' · ')} · Starts <DateOnly value={itinerary.startDate} /> · {itinerary.dayCount} {itinerary.dayCount === 1 ? 'day' : 'days'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2"><CloneItineraryButton itineraryId={itinerary.id} /><ReportButton targetType="ITINERARY" targetId={itinerary.id} ownerId={itinerary.ownerId} /></div>
      </header>

      {itinerary.clonedFrom && <p className="mb-5 text-sm text-muted">Originally shared by {itinerary.clonedFrom.authorName}: “{itinerary.clonedFrom.title}”</p>}
      <section aria-labelledby="days-heading">
        <h2 id="days-heading" className="mb-4 text-xl font-semibold">Day-by-day plan</h2>
        {itinerary.days.length === 0 ? <Card><p className="text-sm text-muted">This itinerary has no days yet.</p></Card> : (
          <ol className="space-y-4">
            {itinerary.days.map((day) => (
              <li key={day.id}>
                <Card>
                  <div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>Day {day.dayNumber} · {cityLabel(cities, day.cityId)}</CardTitle><p className="mt-1 text-sm text-muted"><DateOnly value={day.date} /></p></div><Badge tone="neutral">{cityLabel(cities, day.cityId)}</Badge></div>
                  {day.notes && <p className="mt-4 whitespace-pre-wrap text-sm">{day.notes}</p>}
                  {day.activities.length > 0 && <ul className="mt-4 space-y-3">{day.activities.map((activity) => (
                    <li key={activity.id} className="rounded-md bg-surface p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-medium">{activity.name}</h3><span className="text-sm text-muted">{activity.time ?? 'Time not set'}{activity.cost && <> · <Money amount={activity.cost.amount} currency={activity.cost.currency} /></>}</span></div>
                      {activity.description && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{activity.description}</p>}
                      {activity.images.length > 0 && <ul className="mt-3 flex flex-wrap gap-3">{activity.images.map((image) => <li key={image.id}><a href={image.url} target="_blank" rel="noreferrer" className="block"><Image src={image.url} alt={image.originalName} width={240} height={160} className="h-32 w-48 rounded object-cover" /><span className="mt-1 block text-xs text-muted">{image.originalName}</span></a></li>)}</ul>}
                    </li>
                  ))}</ul>}
                  {day.budgets.length > 0 && <div className="mt-4 border-t border-border pt-3"><h3 className="text-sm font-semibold">Daily budget</h3><ul className="mt-2 divide-y divide-border">{day.budgets.map((entry) => <li key={entry.id} className="flex justify-between gap-3 py-2 text-sm"><span>{entry.category.replaceAll('_', ' ').toLowerCase()}{entry.description ? ` · ${entry.description}` : ''}</span><Money amount={entry.amount} currency={entry.currency} /></li>)}</ul></div>}
                </Card>
              </li>
            ))}
          </ol>
        )}
      </section>
      {itinerary.transportCosts.length > 0 && <section className="mt-8"><h2 className="mb-3 text-xl font-semibold">Between-city transport</h2><Card><ul className="divide-y divide-border">{itinerary.transportCosts.map((cost) => <li key={cost.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{cost.mode}: {cityLabel(cities, cost.fromCityId)} → {cityLabel(cities, cost.toCityId)} · Day {cost.dayNumber ?? itinerary.days.find((day) => day.id === cost.dayId)?.dayNumber ?? '—'}</span><Money amount={cost.amount} currency={cost.currency} /></li>)}</ul></Card></section>}
    </PageContainer>
  );
}
