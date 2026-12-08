// Owner: Member 4. FLT-29: pure logic of the airline moderator's bookings page (no React, no Next.js), so it can
// be unit-tested on its own.
import { errorMessage, isApiError } from '../../lib/api/errors';
import { pageHref, type SearchParams } from '../../lib/api/pagination';
import type { Paginated } from '../../lib/api/types';
import { statusBadge, type BadgeTone } from './booking-list-utils';

/**
 * One item of GET /api/flights/:id/bookings. The backend sends nothing else: no booking id, price or booking
 * time, and never a document number (A-415).
 */
export interface ModeratorBookingItem {
  reference?: string;
  passengers: { fullName: string; type: string }[];
  /** The cabin(s) of this booking on this flight, e.g. ["ECONOMY"]. */
  cabins: string[];
  /** Seats taken on this flight: adults and children. Infants have no seat. */
  seats: number;
  /** CONFIRMED, COMPLETED or CANCELLED. */
  status: string;
}

/** GET /api/flights/:id/bookings: the list envelope plus the flight's free seats per cabin. */
export interface ModeratorBookingsPage extends Paginated<ModeratorBookingItem> {
  seatsRemaining: { cabinClass: string; seatsRemaining: number }[];
}

/**
 * The flight id from the URL in lower case, or null when it is malformed. Lower case matters: the backend
 * compares the id as text to find this flight's cabins, so "6B0D..." would come back with no cabins.
 */
export function readFlightId(value: string): string | null {
  return /^[a-f\d]{24}$/i.test(value) ? value.toLowerCase() : null;
}

export function moderatorBookingsPath(flightId: string): string {
  return `/airline/flights/${flightId}/bookings`;
}

/** The CSV of the whole flight (every page, one row per passenger). Same origin: Next.js forwards /api. */
export function passengerExportHref(flightId: string): string {
  return `/api/flights/${flightId}/passengers/export`;
}

/** The backend's default sort, so it stays out of the URL. */
const DEFAULT_SORT = '-createdAt';

export const MODERATOR_SORTS = [
  { sort: DEFAULT_SORT, label: 'Newest' },
  { sort: 'reference', label: 'Reference' },
  { sort: 'status', label: 'Status' },
] as const;

export type ModeratorSort = (typeof MODERATOR_SORTS)[number]['sort'];

/** The sort from the URL; anything the page does not offer becomes "Newest" (the backend would answer 400). */
export function readModeratorSort(sort: string | undefined): ModeratorSort {
  return MODERATOR_SORTS.find((option) => option.sort === sort)?.sort ?? DEFAULT_SORT;
}

/** The query parameters the page links keep: the chosen sort, and nothing else from the URL. */
export function moderatorListParams(sort: ModeratorSort): SearchParams {
  return sort === DEFAULT_SORT ? {} : { sort };
}

/** A sort link. It always starts at page 1, because the old page number means nothing in the new order. */
export function moderatorSortHref(flightId: string, sort: ModeratorSort): string {
  return pageHref(moderatorBookingsPath(flightId), moderatorListParams(sort), 1);
}

/** "PREMIUM_ECONOMY" becomes "Premium economy". */
export function cabinLabel(cabinClass: string): string {
  const text = cabinClass.replaceAll('_', ' ').toLowerCase();
  return text ? text[0].toUpperCase() + text.slice(1) : 'Unknown cabin';
}

export function seatsLeftLabel(seats: number): string {
  return `${seats} seat${seats === 1 ? '' : 's'} left`;
}

/** GET /api/flights/:id `status` (FLT-30) as a label and a badge colour. */
export function flightStatusBadge(status: string | undefined): { label: string; tone: BadgeTone } | null {
  switch (status) {
    case 'SCHEDULED':
      return { label: 'Scheduled', tone: 'primary' };
    case 'DEPARTED':
      return { label: 'Departed', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Flight cancelled', tone: 'danger' };
    default:
      return null;
  }
}

export interface ModeratorBookingRow {
  key: string;
  reference: string;
  passengers: { name: string; type: string }[];
  cabin: string;
  seats: number;
  status: { label: string; tone: BadgeTone };
}

/** Items have no id, so the unique reference is the row key; the index covers an item without one. */
export function toModeratorRows(items: ModeratorBookingItem[]): ModeratorBookingRow[] {
  return items.map((item, index) => ({
    key: item.reference ?? `row-${index}`,
    reference: item.reference ?? '—',
    passengers: item.passengers.map((passenger) => ({ name: passenger.fullName, type: passenger.type.toLowerCase() })),
    cabin: item.cabins.map(cabinLabel).join(', ') || '—',
    seats: item.seats,
    status: statusBadge(item.status),
  }));
}

export type ListState = 'rows' | 'empty' | 'past-the-end';

/** An empty page can mean "no bookings at all" or "page 5 of a list that has 2 pages". */
export function moderatorListState(data: Pick<ModeratorBookingsPage, 'items' | 'total'>): ListState {
  if (data.items.length > 0) return 'rows';
  return data.total > 0 ? 'past-the-end' : 'empty';
}

export type ModeratorErrorOutcome = { kind: 'forbidden'; message: string } | { kind: 'not-found' } | { kind: 'unexpected' };

/** 403: another airline's flight, shown with the backend's own message. 404: no such flight (A-426). */
export function moderatorErrorOutcome(error: unknown): ModeratorErrorOutcome {
  if (isApiError(error) && error.isForbidden) return { kind: 'forbidden', message: errorMessage(error) };
  if (isApiError(error) && error.isNotFound) return { kind: 'not-found' };
  return { kind: 'unexpected' };
}
