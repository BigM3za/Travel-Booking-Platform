'use client';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ErrorState } from '@/components/ui/error-state';

export default function HotelReservationsModeratorError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <PageContainer>
      <PageHeader title="We couldn't load your hotel's reservations" />
      <ErrorState error={error} onRetry={retry} />
    </PageContainer>
  );
}
