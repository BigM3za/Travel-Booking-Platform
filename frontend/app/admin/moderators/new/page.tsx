import { firstParam } from '@/lib/api/pagination';
import { ModeratorForm } from '@/components/accounts/admin/moderator-form';
import {
  AirlineLookup,
  loadProviders,
  providerKind,
  ProviderTabs,
} from '@/components/accounts/admin/providers';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { ErrorState } from '@/components/ui/error-state';
import { requireRole } from '@/lib/auth/current-user';

export default async function NewModerator({ searchParams }: PageProps<'/admin/moderators/new'>) {
  await requireRole('ADMIN');
  const params = await searchParams;
  const kind = providerKind(params);
  const airlineId = firstParam(params.airlineId);
  const { data, message, lookup, lookupError } = await loadProviders(kind, 1, airlineId);
  return (
    <PageContainer width="narrow">
      <PageHeader
        title="Create a moderator"
        description="Choose the type of provider this moderator will manage."
      />
      <ProviderTabs kind={kind} pathname="/admin/moderators/new" />
      {lookup && <AirlineLookup id={airlineId} error={lookupError} />}
      {message && <ErrorState title={`Could not load ${kind}s`} message={message} />}
      {data &&
        (data.items.length ? (
          <Card>
            <ModeratorForm key={lookup ? airlineId : kind} kind={kind} firstPage={data} />
          </Card>
        ) : (
          <EmptyState
            title={`No ${kind}s available`}
            description="Create a provider before assigning a moderator."
          />
        ))}
    </PageContainer>
  );
}
