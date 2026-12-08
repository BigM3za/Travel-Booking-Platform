import { PageContainer } from '@/components/layout/page';
import { LoadingState } from '@/components/ui/states';

export default function Loading() {
  return <PageContainer><LoadingState label="Loading your itineraries…" /></PageContainer>;
}
