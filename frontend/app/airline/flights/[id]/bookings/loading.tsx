import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading this flight's bookings…" />
      <div className="space-y-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-64" />
      </div>
    </PageContainer>
  );
}
