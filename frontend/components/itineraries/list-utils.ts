// Owner: Member 7. Pure URL helpers for the private itinerary list; list state remains shareable.
import { firstParam, type SearchParams } from '@/lib/api/pagination';

export function readItineraryListParams(params: SearchParams): { page: number; sort: string } {
  const pageText = firstParam(params.page);
  const page = pageText && /^\d+$/.test(pageText) && Number(pageText) > 0 ? Number(pageText) : 1;
  const requestedSort = firstParam(params.sort);
  const sort = ['-updatedAt', 'updatedAt', 'title', '-title', 'startDate', '-startDate'].includes(requestedSort ?? '')
    ? requestedSort!
    : '-updatedAt';
  return { page, sort };
}

export function itineraryListHref(params: SearchParams, page: number): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (key === 'page' || value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) query.append(key, item);
  }
  if (page > 1) query.set('page', String(page));
  const value = query.toString();
  return value ? `/itineraries?${value}` : '/itineraries';
}

