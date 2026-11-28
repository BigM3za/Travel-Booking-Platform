import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TabLinks } from '@/components/ui/tab-links';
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
  return (
    <TabLinks
      label="Provider type"
      className="mb-5"
      items={(['hotel', 'airline'] as const).map((type) => ({
        href: `${pathname}?type=${type}`,
        label: type === 'hotel' ? 'Hotels' : 'Airlines',
        active: type === kind,
      }))}
    />
  );
}

export function AirlineLookup({ id, error }: { id?: string; error?: string }) {
  return (
    <form method="get" className="mb-5 space-y-2">
      <p className="text-sm text-muted">
        The airline directory is unavailable. Look up an airline by its ID.
      </p>
      <input type="hidden" name="type" value="airline" />
      <label className="block text-sm font-medium" htmlFor="airline-id">
        Airline ID
      </label>
      <Input
        name="airlineId"
        id="airline-id"
        defaultValue={id}
        required
        pattern="[a-fA-F0-9]{24}"
        title="24 hexadecimal characters"
        aria-invalid={!!error}
        aria-describedby={error ? 'lookup-error' : undefined}
      />
      {error && (
        <p id="lookup-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" variant="secondary">
        Find airline
      </Button>
    </form>
  );
}

type ProviderResult = {
  data?: Paginated<Provider>;
  message?: string;
  lookup?: boolean;
  lookupError?: string;
};

export async function loadProviders(
  kind: ProviderKind,
  page: number,
  airlineId?: string,
): Promise<ProviderResult> {
  try {
    const data = await serverFetch<Paginated<Provider>>(`/${kind}s`, { query: { page, limit: 20 } });
    return { data };
  } catch (error) {
    if (!isApiError(error)) throw error;
    if (kind !== 'airline' || !error.isNotFound) return { message: error.message };
  }

  // The detail endpoint is already available on Milestone 1 deployments without the directory.
  if (!airlineId) return { lookup: true };
  if (!/^[a-fA-F0-9]{24}$/.test(airlineId))
    return { lookup: true, lookupError: 'Enter a 24-character airline ID.' };
  try {
    const airline = await serverFetch<Provider>(`/airlines/${airlineId}`);
    return { lookup: true, data: { items: [airline], page: 1, limit: 1, totalPages: 1, total: 1 } };
  } catch (error) {
    if (!isApiError(error)) throw error;
    return { lookup: true, lookupError: error.message };
  }
}
