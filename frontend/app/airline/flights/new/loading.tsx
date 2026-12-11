import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer width="narrow">
      <LoadingState label="Loading the flight form…" />
      <Skeleton className="h-96" />
    </PageContainer>
  );
}
