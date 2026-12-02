import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading your booking…" />
      <div className="grid gap-6 md:grid-cols-[1fr_minmax(0,24rem)]">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </PageContainer>
  );
}
