// Owner: Member 3. Shown while /flights renders a search on the server (GEN-16).
import { PageContainer } from '@/components/layout/page';
import { Skeleton } from '@/components/ui/states';

export default function Loading() {
  return (
    <PageContainer>
      <div role="status" aria-live="polite" className="space-y-6">
        <span className="sr-only">Searching flights…</span>
        <Skeleton className="h-9 w-64" />
        <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
          <Skeleton className="h-96 w-full" />
          <div className="space-y-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-48 w-full" />
            ))}
          </div>
        </div>
      </div>
    </PageContainer>
  );
}
