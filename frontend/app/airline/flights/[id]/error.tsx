'use client';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function AirlineFlightError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load this flight" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
