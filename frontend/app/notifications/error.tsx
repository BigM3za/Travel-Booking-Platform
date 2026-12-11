'use client';
// Owner: Member 1. GEN-16: an unexpected error on /notifications, with a retry.
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function NotificationsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load your notifications" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
