// Owner: Member 1. GEN-05: page links for a list whose state lives in the URL (?page=2). Server-compatible:
// plain links, so lists stay server-rendered and shareable. Every other query parameter (filters, sort)
// is kept.
//
//   export default async function Page({ searchParams }: PageProps<'/blog'>) {
//     const params = await searchParams;
//     const { page } = readListParams(params);
//     const data = await serverFetch<Paginated<Post>>('/posts', { query: { page, q: firstParam(params.q) } });
//     ...
//     <Pagination page={data.page} totalPages={data.totalPages} pathname="/blog" searchParams={params} />
//
// In a client component, pass useSearchParams() as searchParams.
import Link from 'next/link';
import { pageHref, pageWindow, type SearchParams } from '@/lib/api/pagination';
import { cx } from './cx';

const ITEM = 'flex min-h-10 min-w-10 items-center justify-center rounded-md px-3 text-sm';

export function Pagination({
  page,
  totalPages,
  pathname,
  searchParams,
  label = 'Pages',
  className,
}: {
  page: number;
  totalPages: number;
  pathname: string;
  searchParams: SearchParams | URLSearchParams;
  label?: string;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  const current = Math.min(Math.max(1, page), totalPages);
  const href = (p: number) => pageHref(pathname, searchParams, p);

  return (
    <nav aria-label={label} className={cx('flex items-center justify-between gap-2 pt-4', className)}>
      {current > 1 ? (
        <Link href={href(current - 1)} rel="prev" className={cx(ITEM, 'border border-border-strong bg-surface hover:bg-slate-50')}>
          Previous
        </Link>
      ) : (
        <span aria-disabled="true" className={cx(ITEM, 'border border-border text-subtle')}>
          Previous
        </span>
      )}

      {/* Phones: "Page 2 of 7". Larger screens: page numbers. */}
      <p className="text-sm text-muted sm:hidden">
        Page {current} of {totalPages}
      </p>
      <ul className="hidden items-center gap-1 sm:flex">
        {pageWindow(current, totalPages).map((item, index) =>
          item === 'gap' ? (
            <li key={`gap-${index}`} aria-hidden="true" className="px-1 text-subtle">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                href={href(item)}
                aria-current={item === current ? 'page' : undefined}
                aria-label={`Page ${item}`}
                className={cx(ITEM, item === current ? 'bg-primary font-semibold text-white' : 'hover:bg-slate-100')}
              >
                {item}
              </Link>
            </li>
          ),
        )}
      </ul>

      {current < totalPages ? (
        <Link href={href(current + 1)} rel="next" className={cx(ITEM, 'border border-border-strong bg-surface hover:bg-slate-50')}>
          Next
        </Link>
      ) : (
        <span aria-disabled="true" className={cx(ITEM, 'border border-border text-subtle')}>
          Next
        </span>
      )}
    </nav>
  );
}
