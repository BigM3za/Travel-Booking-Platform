// Owner: Member 7. ITN-21/GEN-16: public itinerary detail loading state.
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return <PageContainer><LoadingState label="Loading itinerary…" /><Skeleton className="mb-4 h-32" /><Skeleton className="h-64" /></PageContainer>;
}
