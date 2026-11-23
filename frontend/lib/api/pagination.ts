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
