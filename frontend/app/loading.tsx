// Owner: Member 1. GEN-16: shown while a page's server data loads (a Suspense fallback for every route that
// has no loading.tsx of its own). Members can add a closer-fitting loading.tsx in their own route folders.
import { PageContainer } from '@/components/layout/page';
import { LoadingState } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <LoadingState label="Loading page…" />
    </PageContainer>
  );
}
