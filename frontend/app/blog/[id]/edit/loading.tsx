// Owner: Member 8. GEN-04: shown while the post editor loads.
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer width="prose">
      <LoadingState label="Loading the editor…" />
      <Skeleton className="h-96" />
    </PageContainer>
  );
}
