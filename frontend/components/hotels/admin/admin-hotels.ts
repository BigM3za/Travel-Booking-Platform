// Owner: Member 5. HTL-01, ACC-15: the administrator's hotel list (/admin/hotels): the filters kept in the URL and
// the matching GET /api/hotels query. Pure logic (no React, no Next.js), unit-tested in tests/unit/hotels-admin.test.ts.
// The backend checks every filter again (HotelListQueryDto) and only shows deactivated hotels to admins.
import { firstParam, pageHref, type SearchParams } from '@/lib/api/pagination';

export const ADMIN_HOTELS_PATH = '/admin/hotels';
export const ADMIN_HOTELS_PAGE_SIZE = 20;
/** backend HotelListQueryDto: the name search is at most 100 characters. */
export const MAX_HOTEL_SEARCH = 100;

/** One item of GET /api/hotels for an administrator (deactivated hotels included), after normalizeIds. */
export interface AdminHotel {
  id: string;
  name: string;
  address: string;
  cityId: string;
  countryCode: string;
  starClass: number;
  imageUrl: string | null;
  ratingAvg: number | null;
  ratingCount: number;
  isActive: boolean;
  createdAt: string;
}

export const HOTEL_STATUS_FILTERS = ['active', 'inactive'] as const;
export type HotelStatusFilter = (typeof HOTEL_STATUS_FILTERS)[number];

export const HOTEL_STATUS_TABS: { status: HotelStatusFilter | undefined; label: string }[] = [
  { status: undefined, label: 'All' },
  { status: 'active', label: 'Active' },
  { status: 'inactive', label: 'Inactive' },
];

/** The backend's allowed sorts (name is the default, so it never appears in the URL). */
export const HOTEL_SORTS = [
  { value: 'name', label: 'Name (A to Z)' },
  { value: '-starClass', label: 'Stars (most first)' },
  { value: '-ratingAvg', label: 'Rating (best first)' },
  { value: '-createdAt', label: 'Newest first' },
] as const;
export type HotelSort = (typeof HOTEL_SORTS)[number]['value'];

export interface AdminHotelFilters {
  status?: HotelStatusFilter;
  search?: string;
  countryCode?: string;
  cityId?: string;
  /** undefined = by name (the default). */
  sort?: Exclude<HotelSort, 'name'>;
}

function text(value: string | undefined, max: number): string | undefined {
  const trimmed = value?.trim().slice(0, max);
  return trimmed ? trimmed : undefined;
}

/** The filters from the URL. Anything unknown is dropped, so a hand-edited link still shows a list. */
export function readAdminHotelFilters(params: SearchParams): AdminHotelFilters {
  const status = firstParam(params.status)?.trim().toLowerCase();
  const country = firstParam(params.countryCode)?.trim().toUpperCase();
  const sort = firstParam(params.sort)?.trim();
  return {
    status: HOTEL_STATUS_FILTERS.find((s) => s === status),
    search: text(firstParam(params.search), MAX_HOTEL_SEARCH),
    countryCode: country && /^[A-Z]{2,3}$/.test(country) ? country : undefined,
    cityId: text(firstParam(params.cityId), 100),
    sort: HOTEL_SORTS.find((s) => s.value === sort && s.value !== 'name')?.value as AdminHotelFilters['sort'],
  };
}

/** True when anything narrows the list (the sort doesn't). */
export function isFiltered(filters: AdminHotelFilters): boolean {
  return !!(filters.status || filters.search || filters.countryCode || filters.cityId);
}

/** The GET /api/hotels query for these filters and page. */
export function adminHotelsQuery(filters: AdminHotelFilters, page: number): Record<string, string | number | undefined> {
  return {
    page,
    limit: ADMIN_HOTELS_PAGE_SIZE,
    search: filters.search,
    countryCode: filters.countryCode,
    cityId: filters.cityId,
    isActive: filters.status === 'active' ? 'true' : filters.status === 'inactive' ? 'false' : undefined,
    sort: filters.sort ?? 'name',
  };
}

/** The query parameters the page keeps in its links (only those that are set). */
export function adminHotelsParams(filters: AdminHotelFilters): SearchParams {
  const params: SearchParams = {};
  for (const key of ['status', 'search', 'countryCode', 'cityId', 'sort'] as const) {
    if (filters[key]) params[key] = filters[key];
  }
  return params;
}

export function adminHotelsHref(filters: AdminHotelFilters, page = 1): string {
  return pageHref(ADMIN_HOTELS_PATH, adminHotelsParams(filters), page);
}

export type HotelListState = 'rows' | 'past-the-end' | 'no-match' | 'empty';

/** What the page shows: the rows, "no hotel on this page", "no hotel matches" or "no hotels yet". */
export function hotelListState(data: { items: unknown[]; total: number }, filtered: boolean): HotelListState {
  if (data.items.length > 0) return 'rows';
  if (data.total > 0) return 'past-the-end';
  return filtered ? 'no-match' : 'empty';
}
