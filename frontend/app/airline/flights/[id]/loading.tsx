import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading the flight…" />
      <div className="space-y-4">
        <Skeleton className="h-56" />
        <Skeleton className="h-56" />
      </div>
    </PageContainer>
  );
}
