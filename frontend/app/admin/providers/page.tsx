import { ProviderAction } from '@/components/accounts/admin/provider-action';
import {
  AirlineLookup,
  loadProviders,
  providerKind,
  ProviderTabs,
} from '@/components/accounts/admin/providers';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { ErrorState } from '@/components/ui/error-state';
import { firstParam, readListParams } from '@/lib/api/pagination';
import { requireRole } from '@/lib/auth/current-user';

export default async function ProvidersPage({ searchParams }: PageProps<'/admin/providers'>) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const kind = providerKind(params);
  const airlineId = firstParam(params.airlineId);
  const { data, message, lookup, lookupError } = await loadProviders(
    kind,
    readListParams(params).page,
    airlineId,
  );
  return (
    <PageContainer>
      <PageHeader title="Providers" />
      <ProviderTabs kind={kind} pathname="/admin/providers" />
      {lookup && <AirlineLookup id={airlineId} error={lookupError} />}
      {message && <ErrorState title={`Could not load ${kind}s`} message={message} />}
      {data && (
        <>
          {!data.items.length && <EmptyState title={`No ${kind}s on this page`} />}
          <ul className="grid gap-3">
            {data.items.map((provider) => (
              <li
                key={provider.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-4"
              >
                <div>
                  <h2 className="font-semibold">{provider.name}</h2>
                  <p className="text-sm text-muted">{provider.isActive ? 'Active' : 'Inactive'}</p>
                </div>
                <ProviderAction kind={kind} provider={provider} />
              </li>
            ))}
          </ul>
          <Pagination
            pathname="/admin/providers"
            searchParams={params}
            page={data.page}
            totalPages={data.totalPages}
          />
        </>
      )}
    </PageContainer>
  );
}
