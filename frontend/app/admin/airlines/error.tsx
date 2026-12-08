'use client';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function AdminAirlinesError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load the airlines" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
