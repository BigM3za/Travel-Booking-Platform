import type { ReactNode } from 'react';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Input, Select } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { isApiError } from '@/lib/api/errors';
import { firstParam, readListParams, type SearchParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';

export type Filter = { name: string; label: string; options?: readonly string[]; type?: 'date' | 'text' };

export function humanize(value: string) {
  return value
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, (first) => first.toUpperCase());
}

export async function AdminList<T extends { id: string }>({
  title,
  pathname,
  endpoint,
  params,
  filters,
  render,
  children,
}: {
  title: string;
  pathname: string;
  endpoint: string;
  params: SearchParams;
  filters: Filter[];
  render: (item: T) => ReactNode;
  children?: ReactNode;
}) {
  await requireRole('ADMIN');
  const query = Object.fromEntries(filters.map(({ name }) => [name, firstParam(params[name])?.trim()]));
  for (const name of ['from', 'to']) {
    if (query[name] && /^\d{4}-\d{2}-\d{2}$/.test(query[name])) {
      query[name] += name === 'from' ? 'T00:00:00.000Z' : 'T23:59:59.999Z';
    }
  }
  let data: Paginated<T> | undefined;
  let message: string | undefined;
  let fieldErrors: Record<string, string[]> = {};
  try {
    data = await serverFetch<Paginated<T>>(endpoint, { query: { ...readListParams(params), ...query } });
  } catch (error) {
    if (!isApiError(error)) throw error;
    message = error.message;
    fieldErrors = error.fieldErrors;
  }
  return (
    <PageContainer>
      <PageHeader title={title} />
      {children}
      {filters.length > 0 && (
        <form
          method="get"
          action={pathname}
          className="mb-6 grid gap-4 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filters.map(({ name, label, options, type }) => (
            <label key={name} className="grid gap-1 text-sm font-medium">
              {label}
              {options ? (
                <Select name={name} defaultValue={firstParam(params[name]) ?? ''}>
                  <option value="">All</option>
                  {options.map((value) => (
                    <option value={value} key={value}>
                      {humanize(value)}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input name={name} type={type ?? 'text'} defaultValue={firstParam(params[name]) ?? ''} />
              )}
              {fieldErrors[name] && <span className="text-danger">{fieldErrors[name].join(' ')}</span>}
            </label>
          ))}
          <div className="flex items-end gap-3">
            <Button type="submit">Apply filters</Button>
            <Link className="mb-2 text-sm text-primary underline" href={pathname}>
              Clear filters
            </Link>
          </div>
        </form>
      )}
      {message && <ErrorState title={`Could not load ${title.toLowerCase()}`} message={message} />}
      {data && (
        <>
          {data.items.length === 0 ? (
            <EmptyState title="No results" description="There are no records on this page." />
          ) : (
            <ul className="grid gap-3">
              {data.items.map((item) => (
                <li
                  key={item.id}
                  className="min-w-0 break-words rounded-lg border border-border bg-surface p-4"
                >
                  {render(item)}
                </li>
              ))}
            </ul>
          )}
          <Pagination
            pathname={pathname}
            searchParams={params}
            page={data.page}
            totalPages={data.totalPages}
          />
        </>
      )}
    </PageContainer>
  );
}
