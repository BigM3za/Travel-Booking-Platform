// Owner: Member 3. FLT-01: types and pure helpers of the administrator's airline list (no React, no Next.js),
// unit-tested in tests/unit/airline-flight-forms.test.ts.
import { pageHref, type SearchParams } from '../../lib/api/pagination';

export const ADMIN_AIRLINES_PATH = '/admin/airlines';

/** One item of GET /api/airlines for an administrator (inactive airlines included). */
export interface AdminAirline {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
  logo?: { url: string } | null;
}

export const ACTIVE_FILTERS = ['active', 'inactive'] as const;
export type ActiveFilter = (typeof ACTIVE_FILTERS)[number];

export const ACTIVE_TABS: { status: ActiveFilter | undefined; label: string }[] = [
  { status: undefined, label: 'All' },
  { status: 'active', label: 'Active' },
  { status: 'inactive', label: 'Inactive' },
];

/** The status from the URL (?status=active). Anything else means "all". */
export function readActiveFilter(value: string | undefined): ActiveFilter | undefined {
  const lower = value?.trim().toLowerCase();
  return ACTIVE_FILTERS.find((filter) => filter === lower);
}

/** The backend's `isActive` query value for a filter; undefined = both. */
export function activeQuery(filter: ActiveFilter | undefined): 'true' | 'false' | undefined {
  if (filter === 'active') return 'true';
  if (filter === 'inactive') return 'false';
  return undefined;
}

/** The airline search from the URL: trimmed, at most 100 characters (the name limit), or undefined. */
export function readAirlineSearch(value: string | undefined): string | undefined {
  const text = value?.trim().slice(0, 100);
  return text ? text : undefined;
}

/** The query parameters the list keeps in its links. */
export function adminAirlinesParams({ status, search }: { status?: ActiveFilter; search?: string }): SearchParams {
  const params: SearchParams = {};
  if (status) params.status = status;
  if (search) params.search = search;
  return params;
}

export function adminAirlinesHref({ status, search, page = 1 }: { status?: ActiveFilter; search?: string; page?: number }): string {
  return pageHref(ADMIN_AIRLINES_PATH, adminAirlinesParams({ status, search }), page);
}
