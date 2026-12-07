'use client';
// Owner: Member 5. The hotel dashboard pages' error state (GEN-04): an unexpected failure (backend down) with "Try
// again". Expected API errors are shown on the page itself.
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function HotelDashboardError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load your hotel dashboard" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
