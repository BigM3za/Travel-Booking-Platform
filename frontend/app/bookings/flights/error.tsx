'use client';

import { useEffect } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function FlightBookingsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('Flight bookings list failed to render', error);
  }, [error]);

  return (
    <PageContainer>
      <PageHeader title="We couldn't load your flight bookings" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
