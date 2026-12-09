'use client';
// Owner: Member 5. An unexpected failure on /admin/hotels (a handled backend error shows inside the page instead).
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function AdminHotelsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load the hotels" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
