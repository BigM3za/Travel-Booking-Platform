// Owner: Member 3. Shown while /flights/[id] renders on the server (GEN-16).
import { PageContainer } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <div role="status" aria-live="polite" className="space-y-6">
        <span className="sr-only">Loading the flight…</span>
        <Skeleton className="h-9 w-72" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
          <div className="space-y-4">
            <Skeleton className="h-48 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
