import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer width="narrow">
      <LoadingState label="Checking your payment…" />
      <Skeleton className="h-40" />
    </PageContainer>
  );
}
