import Link from 'next/link';
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import { isApiError } from '@/lib/api/errors';
import type { Paginated } from '@/lib/api/types';

export type ProviderKind = 'hotel' | 'airline';
export type Provider = { id: string; name: string; isActive: boolean };

export function providerKind(params: SearchParams): ProviderKind {
  return firstParam(params.type) === 'airline' ? 'airline' : 'hotel';
}

export function ProviderTabs({ kind, pathname }: { kind: ProviderKind; pathname: string }) {
  return <nav aria-label="Provider type" className="mb-5 flex gap-4">
    {(['hotel', 'airline'] as const).map((type) =>
      <Link key={type} href={`${pathname}?type=${type}`} aria-current={type === kind ? 'page' : undefined}
        className={type === kind ? 'border-b-2 border-primary font-semibold' : 'text-primary underline'}>
        {type === 'hotel' ? 'Hotels' : 'Airlines'}
      </Link>)}
  </nav>;
}

export async function loadProviders(kind: ProviderKind, page: number) {
  try {
    const data = await serverFetch<Paginated<Provider>>(`/${kind}s`, { query: { page, limit: 20 } });
    return { data };
  } catch (error) {
    if (!isApiError(error)) throw error;
    return { message: error.message };
  }
}
