'use client';

import { useEffect } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function AirlineFlightBookingsError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error('Airline flight bookings failed to render', error);
  }, [error]);

  return (
    <PageContainer>
      <PageHeader title="We couldn't load this flight's bookings" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
