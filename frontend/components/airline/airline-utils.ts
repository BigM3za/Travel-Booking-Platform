// Owner: Member 3. FLT-01, FLT-08, FLT-09, FLT-30: types and pure helpers of the airline moderator dashboard (no React,
// no Next.js), so they are unit-tested in tests/unit/airline-dashboard.test.ts.
import { pageHref, type SearchParams } from '../../lib/api/pagination';
import type { Paginated } from '../../lib/api/types';
import type { BadgeTone } from '../ui/badge';

/** PREMIUM_ECONOMY -> "Premium economy". */
export function cabinLabel(value: string): string {
  const text = value.replaceAll('_', ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** FLT-09: the airline's refund tiers as sentences, most generous first (the highest threshold that applies wins). */
export function describeRefundTiers(tiers: { daysBefore: number; refundPercent: number }[]): string[] {
  if (tiers.length === 0) return ['No refund if you cancel.'];
  const lines = [...tiers]
    .sort((a, b) => b.daysBefore - a.daysBefore)
    .map(({ daysBefore, refundPercent }) => {
      const when =
        daysBefore === 0
          ? 'Up to departure'
          : `${daysBefore} ${daysBefore === 1 ? 'day' : 'days'} or more before departure`;
      return `${when}: ${refundPercent}% refund`;
    });
  const lowest = Math.min(...tiers.map((t) => t.daysBefore));
  if (lowest > 0) lines.push(`Less than ${lowest} ${lowest === 1 ? 'day' : 'days'} before departure: no refund`);
  return lines;
}

/** GET /api/airlines/:id (backend AirlineDto, ids as `id`). */
export interface AirlineProfile {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  logo?: { id: string; url: string } | null;
  baggagePolicy?: { extraBagPrice: number; maxExtraBags: number };
  cancellationPolicy?: { tiers: { daysBefore: number; refundPercent: number }[] };
}

export interface AirlineFlightCabin {
  id: string;
  cabinClass: string;
  seatsTotal: number;
  seatsAvailable: number;
  seatsHeld: number;
  seatsBooked: number;
  price: number;
}

/** One item of GET /api/airlines/:id/flights (FLT-30): UTC instants plus the airports' zones (GEN-06). */
export interface AirlineFlight {
  id: string;
  flightNumber: string;
  status: string;
  departureAirport: string;
  arrivalAirport: string;
  departureAt: string;
  arrivalAt: string;
  departureTimezone: string;
  arrivalTimezone: string;
  cabins: AirlineFlightCabin[];
}

export type AirlineFlightsPage = Paginated<AirlineFlight>;

export const AIRLINE_FLIGHTS_PATH = '/airline/flights';

export const FLIGHT_STATUSES = ['SCHEDULED', 'CANCELLED', 'DEPARTED'] as const;
export type FlightStatusName = (typeof FLIGHT_STATUSES)[number];

export const STATUS_TABS: { status: FlightStatusName | undefined; label: string }[] = [
  { status: undefined, label: 'All' },
  { status: 'SCHEDULED', label: 'Scheduled' },
  { status: 'CANCELLED', label: 'Cancelled' },
  { status: 'DEPARTED', label: 'Departed' },
];

/** The status from the URL (?status=scheduled). Anything else means "all" (the backend would answer 400). */
export function readFlightStatus(value: string | undefined): FlightStatusName | undefined {
  const upper = value?.trim().toUpperCase();
  return FLIGHT_STATUSES.find((status) => status === upper);
}

/** The flight-number search from the URL: trimmed, at most 8 characters (the backend's limit), or undefined. */
export function readFlightSearch(value: string | undefined): string | undefined {
  const text = value?.trim().slice(0, 8);
  return text ? text : undefined;
}

/** The query parameters the list keeps in its links: the status and the search, nothing else from the URL. */
export function flightsListParams({ status, search }: { status?: FlightStatusName; search?: string }): SearchParams {
  const params: SearchParams = {};
  if (status) params.status = status.toLowerCase();
  if (search) params.search = search;
  return params;
}

/** A link to the flights list. Filters stay in the URL, so the list is shareable. */
export function flightsHref({ status, search, page = 1 }: { status?: FlightStatusName; search?: string; page?: number }): string {
  return pageHref(AIRLINE_FLIGHTS_PATH, flightsListParams({ status, search }), page);
}

export function flightStatusBadge(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'SCHEDULED':
      return { label: 'Scheduled', tone: 'primary' };
    case 'DEPARTED':
      return { label: 'Departed', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'danger' };
    default:
      return { label: status, tone: 'neutral' };
  }
}

/** "Economy: 120 of 180 seats free". */
export function cabinSummary(cabin: Pick<AirlineFlightCabin, 'cabinClass' | 'seatsAvailable' | 'seatsTotal'>): string {
  return `${cabinLabel(cabin.cabinClass)}: ${cabin.seatsAvailable} of ${cabin.seatsTotal} seats free`;
}

export type FlightsListState = 'rows' | 'empty' | 'no-match' | 'past-the-end';

/** An empty page can mean "no flights at all", "no flight matches the filter" or "page 5 of a 2-page list". */
export function flightsListState(data: { items: unknown[]; total: number }, filtered: boolean): FlightsListState {
  if (data.items.length > 0) return 'rows';
  if (data.total > 0) return 'past-the-end';
  return filtered ? 'no-match' : 'empty';
}

export interface TierFormValue {
  daysBefore: string;
  refundPercent: string;
}

/** The saved tiers as form text, the longest notice first. */
export function toTiersForm(tiers: { daysBefore: number; refundPercent: number }[] | undefined): TierFormValue[] {
  return [...(tiers ?? [])]
    .sort((a, b) => b.daysBefore - a.daysBefore)
    .map((tier) => ({ daysBefore: String(tier.daysBefore), refundPercent: String(tier.refundPercent) }));
}

export function toBaggageForm(policy: AirlineProfile['baggagePolicy']): { extraBagPrice: string; maxExtraBags: string } {
  return policy
    ? { extraBagPrice: String(policy.extraBagPrice), maxExtraBags: String(policy.maxExtraBags) }
    : { extraBagPrice: '', maxExtraBags: '' };
}
