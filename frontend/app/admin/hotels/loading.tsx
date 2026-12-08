// Owner: Member 5. Shown while /admin/hotels reads the hotel list.
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading hotels…" />
      <div className="space-y-3">
        <Skeleton className="h-14" />
        <Skeleton className="h-28" />
        <Skeleton className="h-28" />
      </div>
    </PageContainer>
  );
}
