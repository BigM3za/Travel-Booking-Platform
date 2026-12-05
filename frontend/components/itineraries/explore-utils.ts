// Owner: Member 7. URL state helpers for public itinerary discovery (ITN-21).
import { firstParam, type SearchParams } from '@/lib/api/pagination';

export const EXPLORE_KEYWORD_MAX = 100;
export const EXPLORE_MAX_DAYS = 60;

export interface ExploreState {
  q?: string;
  country?: string;
  city?: string;
  minDays?: number;
  maxDays?: number;
  page: number;
}

function positiveInteger(value: string | undefined, max: number): number | undefined {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : undefined;
}

export function readExploreState(params: SearchParams): ExploreState {
  const q = firstParam(params.q)?.trim().slice(0, EXPLORE_KEYWORD_MAX);
  const country = firstParam(params.country)?.trim().toUpperCase();
  const city = firstParam(params.city)?.trim();
  const minDays = positiveInteger(firstParam(params.minDays), EXPLORE_MAX_DAYS);
  const maxDays = positiveInteger(firstParam(params.maxDays), EXPLORE_MAX_DAYS);
  const rangeIsValid = minDays === undefined || maxDays === undefined || minDays <= maxDays;
  const page = positiveInteger(firstParam(params.page), Number.MAX_SAFE_INTEGER) ?? 1;
  return {
    q: q || undefined,
    country: country || undefined,
    city: city || undefined,
    ...(rangeIsValid ? { minDays, maxDays } : {}),
    page,
  };
}

export function hasExploreFilters(state: ExploreState): boolean {
  return Boolean(state.q || state.country || state.city || state.minDays || state.maxDays);
}
