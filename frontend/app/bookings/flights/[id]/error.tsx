'use client';

import { useEffect } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function FlightBookingDetailsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('Flight booking details failed to render', error);
  }, [error]);

  return (
    <PageContainer>
      <PageHeader title="We couldn't load this booking" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
