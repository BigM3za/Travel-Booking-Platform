'use client';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function CheckoutError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer width="narrow">
      <PageHeader title="We couldn't load checkout" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
