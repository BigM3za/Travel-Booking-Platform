// Owner: Member 5. Shown while /hotels/[id] renders on the server (GEN-16).
import { PageContainer } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <div role="status" aria-live="polite" className="space-y-6">
        <span className="sr-only">Loading the hotel…</span>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-56 w-full sm:h-80" />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
          <Skeleton className="h-48 w-full" />
        </div>
      </div>
    </PageContainer>
  );
}
