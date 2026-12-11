// Owner: Member 7. ITN-21/GEN-16: public itinerary search loading state.
import { PageContainer } from '@/components/layout/page';
import { LoadingState, Skeleton } from '@/components/ui/states';

export default function Loading() {
  return <PageContainer><LoadingState label="Loading public itineraries…" /><div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-40" /><Skeleton className="h-40" /></div></PageContainer>;
}
