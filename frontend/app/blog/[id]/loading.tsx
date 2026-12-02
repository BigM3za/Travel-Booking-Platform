// Owner: Member 8. GEN-04: shown while a post loads (first visit, before it is cached).
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer width="prose">
      <LoadingState label="Loading the post…" />
      <Skeleton className="mb-3 h-10 w-3/4" />
      <Skeleton className="mb-6 h-4 w-1/3" />
      <Skeleton className="h-64" />
    </PageContainer>
  );
}
