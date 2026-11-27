// Owner: Member 5. The /hotels URL (HTL-11, HTL-12): search state lives in the URL, so results are server-rendered
// and shareable. The names are the backend's own query names (A-66), so the page passes them straight to
// GET /api/hotels/search. Pure (no React), unit-tested in tests/unit/hotels-search-params.test.ts.
//
//   /hotels?cityId=cairo&checkIn=2030-06-10&checkOut=2030-06-13&guests=2&rooms=1&minRating=4&sort=-rating&page=2
import { z } from 'zod';
import type { Query } from '@/lib/api/http';
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import { isYmd } from '@/lib/format/datetime';

/** The backend's sort allow-list for hotel search (price = cheapest qualifying room, rating = average). */
export const HOTEL_SORTS = [
  { value: 'price', label: 'Price: low to high' },
  { value: '-price', label: 'Price: high to low' },
  { value: '-rating', label: 'Rating: high to low' },
  { value: 'rating', label: 'Rating: low to high' },
] as const;
export type HotelSort = (typeof HOTEL_SORTS)[number]['value'];

/** Minimum average rating choices (the backend accepts 1 to 5). */
export const MIN_RATINGS = [3, 3.5, 4, 4.5] as const;

/** The backend allows at most 20 rooms in one search. */
export const MAX_ROOMS = 20;

export interface HotelSearchState {
  cityId?: string;
  countryCode?: string;
  checkIn?: string;
  checkOut?: string;
  guests: number;
  rooms: number;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort?: HotelSort;
  page: number;
}

/** The stay a hotel page lists free rooms for, and that a booking starts from. */
export interface Stay {
  checkIn: string;
  checkOut: string;
  guests?: number;
  rooms?: number;
}

const DEFAULT_GUESTS = 2;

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

function decimal(value: string | string[] | undefined, min: number, max = Number.MAX_SAFE_INTEGER): number | undefined {
  const raw = text(value);
  if (raw === undefined || !/^\d+(\.\d+)?$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= min && n <= max ? n : undefined;
}

/**
 * What the URL asks for. Malformed values are dropped (the form then shows its default), so a hand-edited URL
 * never breaks the page; the backend still checks everything that is sent.
 */
export function readHotelSearch(params: SearchParams): HotelSearchState {
  const checkIn = text(params.checkIn);
  const checkOut = text(params.checkOut);
  const sort = text(params.sort);
  return {
    cityId: text(params.cityId),
    countryCode: text(params.countryCode)?.toUpperCase(),
    checkIn: checkIn && isYmd(checkIn) ? checkIn : undefined,
    checkOut: checkOut && isYmd(checkOut) ? checkOut : undefined,
    guests: wholeNumber(params.guests, 1) ?? DEFAULT_GUESTS,
    rooms: wholeNumber(params.rooms, 1, MAX_ROOMS) ?? 1,
    minPrice: decimal(params.minPrice, 0),
    maxPrice: decimal(params.maxPrice, 0),
    minRating: decimal(params.minRating, 1, 5),
    sort: HOTEL_SORTS.some((s) => s.value === sort) ? (sort as HotelSort) : undefined,
    page: wholeNumber(params.page, 1) ?? 1,
  };
}

/** True when the URL has both dates. */
export function hasStayDates(state: Pick<HotelSearchState, 'checkIn' | 'checkOut'>): boolean {
  return Boolean(state.checkIn && state.checkOut);
}

/** True when the URL names a city or a country: HTL-11 searches "by city or country", so the backend needs one. */
export function hasDestination(state: Pick<HotelSearchState, 'cityId' | 'countryCode'>): boolean {
  return Boolean(state.cityId || state.countryCode);
}

/** The search fields the backend can name in a 400 (its query names), so the form can show them in place (GEN-02). */
export const SEARCH_FIELDS = [
  'countryCode',
  'cityId',
  'checkIn',
  'checkOut',
  'guests',
  'rooms',
  'minPrice',
  'maxPrice',
  'minRating',
  'sort',
] as const;
export type SearchField = (typeof SEARCH_FIELDS)[number];

/** GET /api/hotels/search's query. A city wins over a country: the backend refuses both (ONE_LOCATION_ONLY). */
export function hotelSearchQuery(state: HotelSearchState): Query {
  return {
    cityId: state.cityId,
    countryCode: state.cityId ? undefined : state.countryCode,
    checkIn: state.checkIn,
    checkOut: state.checkOut,
    guests: state.guests,
    rooms: state.rooms,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    minRating: state.minRating,
    sort: state.sort,
    page: state.page > 1 ? state.page : undefined,
  };
}

/** Same as hotelSearchQuery, without the destination and dates (Member 7's itinerary search sets those). */
export function hotelFilterQuery(state: HotelSearchState): Query {
  const query = hotelSearchQuery(state);
  for (const key of ['cityId', 'countryCode', 'checkIn', 'checkOut']) delete query[key];
  return query;
}

/**
 * A results URL for these values: page 1, empty values and the defaults (1 room, price sort) are left out, and
 * a city wins over a country, as on the home page (A-66). `keep` adds parameters that aren't part of the
 * search, such as Member 7's `group`.
 */
export function hotelResultsHref(
  pathname: string,
  state: Partial<HotelSearchState>,
  keep: Record<string, string> = {},
): string {
  const params = new URLSearchParams(keep);
  const set = (key: string, value: string | number | undefined) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  };
  if (state.cityId) set('cityId', state.cityId);
  else set('countryCode', state.countryCode);
  set('checkIn', state.checkIn);
  set('checkOut', state.checkOut);
  set('guests', state.guests);
  if (state.rooms !== undefined && state.rooms !== 1) set('rooms', state.rooms);
  set('minPrice', state.minPrice);
  set('maxPrice', state.maxPrice);
  set('minRating', state.minRating);
  if (state.sort && state.sort !== 'price') set('sort', state.sort);
  if (state.page !== undefined && state.page > 1) set('page', state.page);
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/** The stay in a hotel page's URL: both dates, check-out after check-in; guests and rooms when valid. */
export function readStay(params: SearchParams): Stay | undefined {
  const state = readHotelSearch(params);
  if (!state.checkIn || !state.checkOut || state.checkOut <= state.checkIn) return undefined;
  return {
    checkIn: state.checkIn,
    checkOut: state.checkOut,
    guests: wholeNumber(params.guests, 1),
    rooms: wholeNumber(params.rooms, 1, MAX_ROOMS),
  };
}

function stayParams(stay: Partial<Stay> | undefined): URLSearchParams {
  const params = new URLSearchParams();
  if (stay?.checkIn && stay.checkOut) {
    params.set('checkIn', stay.checkIn);
    params.set('checkOut', stay.checkOut);
    if (stay.guests) params.set('guests', String(stay.guests));
    if (stay.rooms && stay.rooms > 1) params.set('rooms', String(stay.rooms));
  }
  return params;
}

/** /hotels/[id], carrying the stay so the page lists the rooms free for it (HTL-02, HTL-15). */
export function hotelPageHref(id: string, stay?: Partial<Stay>): string {
  const query = stayParams(stay).toString();
  return query ? `/hotels/${id}?${query}` : `/hotels/${id}`;
}

/**
 * Member 6's booking page for the rooms picked on the hotel page (HTL-15 → HTL-16, A-507):
 * /hotels/{id}/book?checkIn=…&checkOut=…&guests=2&roomIds=a,b. That page assigns the guests per room, holds
 * the rooms and goes on to checkout; the backend checks everything again.
 */
export function hotelBookingHref(id: string, stay: Stay, roomIds: string[]): string {
  const params = stayParams({ checkIn: stay.checkIn, checkOut: stay.checkOut, guests: stay.guests });
  params.set('roomIds', roomIds.join(','));
  return `/hotels/${id}/book?${params.toString()}`;
}

/** What the picked rooms add up to: how many, how many people they sleep, and the stay's total price. */
export function roomSelection(
  rooms: { id: string; maxOccupancy: number; totalPrice: number }[],
  selectedIds: ReadonlySet<string>,
): { count: number; sleeps: number; total: number } {
  const picked = rooms.filter((r) => selectedIds.has(r.id));
  return {
    count: picked.length,
    sleeps: picked.reduce((sum, r) => sum + r.maxOccupancy, 0),
    // Cents, so 0.1 + 0.2 shows as 0.30.
    total: Math.round(picked.reduce((sum, r) => sum + Math.round(r.totalPrice * 100), 0)) / 100,
  };
}

/** The cancellation tiers as sentences, most generous first (HTL-10: the highest threshold that applies wins). */
export function describeTiers(tiers: { daysBefore: number; refundPercent: number }[]): string[] {
  if (tiers.length === 0) return ['No refund if you cancel.'];
  const lines = [...tiers]
    .sort((a, b) => b.daysBefore - a.daysBefore)
    .map(({ daysBefore, refundPercent }) => {
      const when =
        daysBefore === 0
          ? 'Up to check-in day'
          : `${daysBefore} ${daysBefore === 1 ? 'day' : 'days'} or more before check-in`;
      return `${when}: ${refundPercent}% refund`;
    });
  const lowest = Math.min(...tiers.map((t) => t.daysBefore));
  if (lowest > 0) lines.push(`Less than ${lowest} ${lowest === 1 ? 'day' : 'days'} before check-in: no refund`);
  return lines;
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
 * @param today YYYY-MM-DD in the browser's zone: check-in before it is refused.
 * @param withStay false for the filters-only variant (Member 7 sets the destination and dates).
 */
export function hotelSearchFormSchema(today: string, withStay = true) {
  return z
    .object({
      countryCode: z.string(),
      cityId: z.string(),
      checkIn: z.string(),
      checkOut: z.string(),
      guests: count(1, 100, 'At least 1 guest'),
      rooms: count(1, MAX_ROOMS, 'At least 1 room'),
      minPrice: optionalAmount,
      maxPrice: optionalAmount,
      minRating: z.string(),
      sort: z.string(),
    })
    .superRefine((v, ctx) => {
      if (withStay) {
        // A city from a home-page link is enough: its country is filled in once the city list has loaded.
        if (!v.countryCode && !v.cityId) ctx.addIssue({ code: 'custom', path: ['countryCode'], message: 'Choose a country' });
        if (!isYmd(v.checkIn)) ctx.addIssue({ code: 'custom', path: ['checkIn'], message: 'Choose a check-in date' });
        else if (v.checkIn < today) {
          ctx.addIssue({ code: 'custom', path: ['checkIn'], message: "The check-in date can't be in the past" });
        }
        if (!isYmd(v.checkOut)) ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Choose a check-out date' });
        else if (isYmd(v.checkIn) && v.checkOut <= v.checkIn) {
          ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Check-out must be after check-in' });
        }
      }
      if (v.rooms > v.guests) {
        ctx.addIssue({ code: 'custom', path: ['rooms'], message: 'Every room needs at least one guest' });
      }
      const min = v.minPrice.trim() === '' ? undefined : Number(v.minPrice);
      const max = v.maxPrice.trim() === '' ? undefined : Number(v.maxPrice);
      if (min !== undefined && max !== undefined && min > max) {
        ctx.addIssue({ code: 'custom', path: ['maxPrice'], message: 'The maximum must be at least the minimum' });
      }
    });
}

export type HotelSearchFormValues = z.output<ReturnType<typeof hotelSearchFormSchema>>;

/** The form's starting values from the URL's state. */
export function formValuesFrom(state: HotelSearchState): HotelSearchFormValues {
  return {
    countryCode: state.countryCode ?? '',
    cityId: state.cityId ?? '',
    checkIn: state.checkIn ?? '',
    checkOut: state.checkOut ?? '',
    guests: state.guests,
    rooms: state.rooms,
    minPrice: state.minPrice === undefined ? '' : String(state.minPrice),
    maxPrice: state.maxPrice === undefined ? '' : String(state.maxPrice),
    minRating: state.minRating === undefined ? '' : String(state.minRating),
    sort: state.sort ?? 'price',
  };
}

/** The checked form's values as URL state (a new search always starts at page 1). */
export function stateFromForm(values: HotelSearchFormValues): HotelSearchState {
  const amount = (v: string) => (v.trim() === '' ? undefined : Number(v));
  return {
    cityId: values.cityId || undefined,
    countryCode: values.countryCode || undefined,
    checkIn: values.checkIn || undefined,
    checkOut: values.checkOut || undefined,
    guests: values.guests,
    rooms: values.rooms,
    minPrice: amount(values.minPrice),
    maxPrice: amount(values.maxPrice),
    minRating: values.minRating ? Number(values.minRating) : undefined,
    sort: HOTEL_SORTS.some((s) => s.value === values.sort) ? (values.sort as HotelSort) : undefined,
    page: 1,
  };
}

/** The hotel page's stay form: dates and guests (HTL-02, HTL-15). */
export function stayFormSchema(today: string) {
  return z
    .object({
      checkIn: z.string(),
      checkOut: z.string(),
      guests: count(1, 100, 'At least 1 guest'),
    })
    .superRefine((v, ctx) => {
      if (!isYmd(v.checkIn)) ctx.addIssue({ code: 'custom', path: ['checkIn'], message: 'Choose a check-in date' });
      else if (v.checkIn < today) {
        ctx.addIssue({ code: 'custom', path: ['checkIn'], message: "The check-in date can't be in the past" });
      }
      if (!isYmd(v.checkOut)) ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Choose a check-out date' });
      else if (isYmd(v.checkIn) && v.checkOut <= v.checkIn) {
        ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Check-out must be after check-in' });
      }
    });
}

export type StayFormValues = z.output<ReturnType<typeof stayFormSchema>>;
