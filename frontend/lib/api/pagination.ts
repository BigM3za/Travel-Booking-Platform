// Owner: Member 1. GEN-05 helpers for pages whose list state lives in the URL (?page=2&sort=-createdAt):
//
//   export default async function Page({ searchParams }: PageProps<'/notifications'>) {
//     const { page, sort } = readListParams(await searchParams);
//     const data = await serverFetch<Paginated<Item>>('/things', { query: { page, sort } });
//
// The backend validates page, limit and sort again (and answers 400 for bad values).
export type SearchParams = Record<string, string | string[] | undefined>;

/** The first value of a query parameter (?a=1&a=2 gives "1"). */
export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** page (whole number >= 1, default 1), limit (1-50, or undefined for the backend default of 10) and sort. */
export function readListParams(searchParams: SearchParams): { page: number; limit?: number; sort?: string } {
  const page = Number(firstParam(searchParams.page));
  const limit = Number(firstParam(searchParams.limit));
  const sort = firstParam(searchParams.sort)?.trim();
  return {
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    limit: Number.isInteger(limit) && limit >= 1 && limit <= 50 ? limit : undefined,
    sort: sort ? sort : undefined,
  };
}

/**
 * The link for another page of the same list: keeps every other query parameter (filters, sort) and drops
 * `page` for page 1, so /flights?from=CAI&page=1 and /flights?from=CAI are the same URL.
 */
export function pageHref(pathname: string, searchParams: SearchParams | URLSearchParams, page: number): string {
  const params = new URLSearchParams();
  const entries: [string, string][] =
    searchParams instanceof URLSearchParams
      ? [...searchParams.entries()]
      : Object.entries(searchParams).flatMap(([key, value]) =>
          (Array.isArray(value) ? value : value === undefined ? [] : [value]).map((v): [string, string] => [key, v]),
        );
  for (const [key, value] of entries) if (key !== 'page') params.append(key, value);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

/**
 * Which page numbers to show: the first, the last, the current one and its neighbours, with 'gap' for the
 * pages left out. A gap of a single page shows that page instead. pageWindow(5, 10) gives
 * [1, 'gap', 4, 5, 6, 'gap', 10].
 */
export function pageWindow(page: number, totalPages: number, siblings = 1): (number | 'gap')[] {
  if (totalPages < 1) return [];
  const current = Math.min(Math.max(1, page), totalPages);
  const wanted = new Set([1, totalPages]);
  for (let p = current - siblings; p <= current + siblings; p++) if (p >= 1 && p <= totalPages) wanted.add(p);
  const sorted = [...wanted].sort((a, b) => a - b);
  const result: (number | 'gap')[] = [];
  sorted.forEach((p, index) => {
    const previous = sorted[index - 1];
    if (previous !== undefined && p - previous === 2) result.push(p - 1);
    else if (previous !== undefined && p - previous > 2) result.push('gap');
    result.push(p);
  });
  return result;
}
