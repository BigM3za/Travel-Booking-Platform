// Owner: Member 3. The /flights URL (FLT-11, FLT-12, FLT-15): search state lives in the URL, so results are
// server-rendered and shareable. The names are the backend's own query names, so the page passes them straight to
// GET /api/flights/search. Pure (no React), unit-tested in tests/unit/flights-search-params.test.ts.
//
//   One way:    /flights?from=CAI&to=DXB&departureDate=2030-06-10&adults=2&cabinClass=ECONOMY&sort=price
//   Round trip: add &returnDate=2030-06-17. After the traveller picks an outbound flight the URL also carries
//               &outboundId=<flight id>&outboundCabin=ECONOMY, and the page lists the return flights.
import { z } from 'zod';
import type { Query } from '@/lib/api/http';
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import { isYmd } from '@/lib/format/datetime';
import { CABIN_CLASSES, type CabinClassName } from './flight-utils';

/** The backend's sort allow-list for flight search (a "-" prefix is descending). */
export const FLIGHT_SORTS = [
  { value: 'price', label: 'Price: low to high' },
  { value: '-price', label: 'Price: high to low' },
  { value: 'duration', label: 'Duration: shortest first' },
  { value: '-duration', label: 'Duration: longest first' },
  { value: 'departure', label: 'Departure: earliest first' },
  { value: '-departure', label: 'Departure: latest first' },
] as const;
export type FlightSort = (typeof FLIGHT_SORTS)[number]['value'];

export const DEFAULT_SORT: FlightSort = 'price';

export interface Party {
  adults: number;
  children: number;
  infants: number;
}

export interface FlightSearchState extends Party {
  from?: string;
  to?: string;
  departureDate?: string;
  /** Makes it a round trip (FLT-12a). */
  returnDate?: string;
  cabinClass?: CabinClassName;
  /** Total price for the whole party, in the platform currency EGP (FLT-15). */
  minPrice?: number;
  maxPrice?: number;
  sort?: FlightSort;
  page: number;
  /** Round trip step 2: the outbound flight and cabin already picked. */
  outboundId?: string;
  outboundCabin?: CabinClassName;
}

const IATA = /^[A-Z]{3}$/;
const OBJECT_ID = /^[a-f\d]{24}$/i;

function text(value: string | string[] | undefined): string | undefined {
  const v = firstParam(value)?.trim();
  return v ? v : undefined;
}

function wholeNumber(value: string | string[] | undefined, min: number, max = Number.MAX_SAFE_INTEGER): number | undefined {
  const raw = text(value);
  if (raw === undefined || !/^\d+$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= min && n <= max ? n : undefined;
}

function decimal(value: string | string[] | undefined, min: number): number | undefined {
  const raw = text(value);
  if (raw === undefined || !/^\d+(\.\d+)?$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= min ? n : undefined;
}

function cabin(value: string | string[] | undefined): CabinClassName | undefined {
  const v = text(value)?.toUpperCase();
  return CABIN_CLASSES.find((c) => c === v);
}

function airport(value: string | string[] | undefined): string | undefined {
  const v = text(value)?.toUpperCase();
  return v && IATA.test(v) ? v : undefined;
}

/**
 * What the URL asks for. Malformed values are dropped (the form then shows its default), so a hand-edited URL
 * never breaks the page; the backend still checks everything that is sent.
 */
export function readFlightSearch(params: SearchParams): FlightSearchState {
  const departureDate = text(params.departureDate);
  const returnDate = text(params.returnDate);
  const sort = text(params.sort);
  const outboundId = text(params.outboundId);
  return {
    from: airport(params.from),
    to: airport(params.to),
    departureDate: departureDate && isYmd(departureDate) ? departureDate : undefined,
    returnDate: returnDate && isYmd(returnDate) ? returnDate : undefined,
    adults: wholeNumber(params.adults, 1) ?? 1,
    children: wholeNumber(params.children, 0) ?? 0,
    infants: wholeNumber(params.infants, 0) ?? 0,
    cabinClass: cabin(params.cabinClass),
    minPrice: decimal(params.minPrice, 0),
    maxPrice: decimal(params.maxPrice, 0),
    sort: FLIGHT_SORTS.some((s) => s.value === sort) ? (sort as FlightSort) : undefined,
    page: wholeNumber(params.page, 1) ?? 1,
    outboundId: outboundId && OBJECT_ID.test(outboundId) ? outboundId : undefined,
    outboundCabin: cabin(params.outboundCabin),
  };
}

/** True when the URL has the two airports and the departure date, the least the backend needs to search. */
export function hasRoute(state: Pick<FlightSearchState, 'from' | 'to' | 'departureDate'>): boolean {
  return Boolean(state.from && state.to && state.departureDate);
}

export function isRoundTrip(state: Pick<FlightSearchState, 'returnDate'>): boolean {
  return Boolean(state.returnDate);
}

/** The search fields the backend can name in a 400, so the form can show them in place (GEN-02). */
export const SEARCH_FIELDS = [
  'from',
  'to',
  'departureDate',
  'returnDate',
  'adults',
  'children',
  'infants',
  'cabinClass',
  'minPrice',
  'maxPrice',
  'sort',
] as const;
export type SearchField = (typeof SEARCH_FIELDS)[number];

/** GET /api/flights/search's query. The sort is always sent, so the page and the form agree on the order. */
export function flightSearchQuery(state: FlightSearchState): Query {
  return {
    from: state.from,
    to: state.to,
    departureDate: state.departureDate,
    returnDate: state.returnDate,
    adults: state.adults,
    children: state.children,
    infants: state.infants,
    cabinClass: state.cabinClass,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    sort: state.sort ?? DEFAULT_SORT,
    page: state.page > 1 ? state.page : undefined,
  };
}

/**
 * A results URL for these values: page 1, empty values and the defaults (1 adult, 0 children, 0 infants) are left
 * out. `keep` adds parameters that aren't part of the search, such as Member 7's `group`.
 */
export function flightResultsHref(
  pathname: string,
  state: Partial<FlightSearchState>,
  keep: Record<string, string> = {},
): string {
  const params = new URLSearchParams(keep);
  const set = (key: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  };
  set('from', state.from);
  set('to', state.to);
  set('departureDate', state.departureDate);
  set('returnDate', state.returnDate);
  if (state.adults !== undefined && state.adults !== 1) set('adults', state.adults);
  if (state.children) set('children', state.children);
  if (state.infants) set('infants', state.infants);
  set('cabinClass', state.cabinClass);
  set('minPrice', state.minPrice);
  set('maxPrice', state.maxPrice);
  set('sort', state.sort);
  if (state.page !== undefined && state.page > 1) set('page', state.page);
  set('outboundId', state.outboundId);
  set('outboundCabin', state.outboundCabin);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** Round trip: the link that picks this outbound flight and cabin, then lists the return flights from page 1. */
export function selectOutboundHref(
  pathname: string,
  state: FlightSearchState,
  flightId: string,
  cabinClass: string,
  keep: Record<string, string> = {},
): string {
  return flightResultsHref(
    pathname,
    { ...state, outboundId: flightId, outboundCabin: cabin(cabinClass), page: 1 },
    keep,
  );
}

/** Round trip: the link that drops the picked outbound flight and goes back to the outbound list. */
export function clearOutboundHref(pathname: string, state: FlightSearchState, keep: Record<string, string> = {}): string {
  return flightResultsHref(pathname, { ...state, outboundId: undefined, outboundCabin: undefined, page: 1 }, keep);
}

/**
 * Member 4's booking page (FLT-12 -> FLT-19): /flights/{id}/book. The outbound cabin is named by its class
 * (?cabinClass=), the return flight and its cabin by id (?returnFlightId=&returnCabinId=). That page holds the
 * seats; the backend checks everything again.
 */
export function flightBookingHref(
  flightId: string,
  party: Party,
  options: { cabinClass: string; returnFlightId?: string; returnCabinId?: string },
): string {
  const params = new URLSearchParams({
    cabinClass: options.cabinClass,
    adults: String(party.adults),
    children: String(party.children),
    infants: String(party.infants),
  });
  if (options.returnFlightId && options.returnCabinId) {
    params.set('returnFlightId', options.returnFlightId);
    params.set('returnCabinId', options.returnCabinId);
  }
  return `/flights/${encodeURIComponent(flightId)}/book?${params.toString()}`;
}

/** /flights/[id], carrying the party so its "Book" buttons keep the passenger counts. */
export function flightPageHref(id: string, party?: Party): string {
  if (!party) return `/flights/${encodeURIComponent(id)}`;
  const params = new URLSearchParams({
    adults: String(party.adults),
    children: String(party.children),
    infants: String(party.infants),
  });
  return `/flights/${encodeURIComponent(id)}?${params.toString()}`;
}

/** The form behind the search card. Numbers the user types stay text until checked, so an empty box is "any". */
const optionalAmount = z.string().refine((v) => v.trim() === '' || (/^\d+(\.\d+)?$/.test(v.trim()) && Number(v) >= 0), {
  error: 'Enter an amount of 0 or more',
});

const count = (min: number, max: number, message: string) =>
  z
    .number({ error: 'Enter a number' })
    .int({ error: 'Enter a whole number' })
    .min(min, { error: message })
    .max(max, { error: `At most ${max}` });

/**
 * @param today YYYY-MM-DD in the browser's zone: a departure before it is refused.
 * @param withRoute false for the filters-only variant (the host page, such as an itinerary, sets route and dates).
 */
export function flightSearchFormSchema(today: string, withRoute = true) {
  return z
    .object({
      tripType: z.enum(['ONE_WAY', 'ROUND_TRIP']),
      from: z.string(),
      to: z.string(),
      departureDate: z.string(),
      returnDate: z.string(),
      adults: count(1, 100, 'At least 1 adult'),
      children: count(0, 100, 'Enter 0 or more'),
      infants: count(0, 100, 'Enter 0 or more'),
      cabinClass: z.string(),
      minPrice: optionalAmount,
      maxPrice: optionalAmount,
      sort: z.string(),
    })
    .superRefine((v, ctx) => {
      if (withRoute) {
        if (!IATA.test(v.from)) ctx.addIssue({ code: 'custom', path: ['from'], message: 'Choose a departure airport' });
        if (!IATA.test(v.to)) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Choose an arrival airport' });
        else if (v.to === v.from) ctx.addIssue({ code: 'custom', path: ['to'], message: 'Choose a different arrival airport' });
        if (!isYmd(v.departureDate)) ctx.addIssue({ code: 'custom', path: ['departureDate'], message: 'Choose a departure date' });
        else if (v.departureDate < today) {
          ctx.addIssue({ code: 'custom', path: ['departureDate'], message: "The departure date can't be in the past" });
        }
        if (v.tripType === 'ROUND_TRIP') {
          if (!isYmd(v.returnDate)) ctx.addIssue({ code: 'custom', path: ['returnDate'], message: 'Choose a return date' });
          else if (isYmd(v.departureDate) && v.returnDate < v.departureDate) {
            ctx.addIssue({ code: 'custom', path: ['returnDate'], message: "The return can't be before the departure" });
          }
        }
      }
      if (v.infants > v.adults) {
        ctx.addIssue({ code: 'custom', path: ['infants'], message: 'Each infant needs an adult (infants cannot outnumber adults)' });
      }
      const min = v.minPrice.trim() === '' ? undefined : Number(v.minPrice);
      const max = v.maxPrice.trim() === '' ? undefined : Number(v.maxPrice);
      if (min !== undefined && max !== undefined && min > max) {
        ctx.addIssue({ code: 'custom', path: ['maxPrice'], message: 'The maximum must be at least the minimum' });
      }
    });
}

export type FlightSearchFormValues = z.output<ReturnType<typeof flightSearchFormSchema>>;

/** The form's starting values from the URL's state. */
export function formValuesFrom(state: FlightSearchState): FlightSearchFormValues {
  return {
    tripType: state.returnDate ? 'ROUND_TRIP' : 'ONE_WAY',
    from: state.from ?? '',
    to: state.to ?? '',
    departureDate: state.departureDate ?? '',
    returnDate: state.returnDate ?? '',
    adults: state.adults,
    children: state.children,
    infants: state.infants,
    cabinClass: state.cabinClass ?? '',
    minPrice: state.minPrice === undefined ? '' : String(state.minPrice),
    maxPrice: state.maxPrice === undefined ? '' : String(state.maxPrice),
    sort: state.sort ?? DEFAULT_SORT,
  };
}

/** The checked form's values as URL state. A new search always starts at page 1 with no outbound flight picked. */
export function stateFromForm(values: FlightSearchFormValues): FlightSearchState {
  const amount = (v: string) => (v.trim() === '' ? undefined : Number(v));
  return {
    from: values.from || undefined,
    to: values.to || undefined,
    departureDate: values.departureDate || undefined,
    returnDate: values.tripType === 'ROUND_TRIP' && values.returnDate ? values.returnDate : undefined,
    adults: values.adults,
    children: values.children,
    infants: values.infants,
    cabinClass: CABIN_CLASSES.find((c) => c === values.cabinClass),
    minPrice: amount(values.minPrice),
    maxPrice: amount(values.maxPrice),
    sort: FLIGHT_SORTS.find((s) => s.value === values.sort)?.value,
    page: 1,
  };
}
