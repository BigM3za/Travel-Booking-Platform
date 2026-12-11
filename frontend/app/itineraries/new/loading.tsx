import { PageContainer } from '@/components/layout/page';
import { LoadingState } from '@/components/ui/states';

export default function Loading() {
  return <PageContainer width="narrow"><LoadingState label="Preparing your itinerary form…" /></PageContainer>;
}
