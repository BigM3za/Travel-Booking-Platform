'use client';

import { useEffect } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function FlightBookingDetailsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Flight booking details failed to render', error);
  }, [error]);

  return (
    <PageContainer>
      <PageHeader title="We couldn't load this booking" />
      <ErrorState error={error} onRetry={reset} />
    </PageContainer>
  );
}
