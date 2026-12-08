import { PageContainer } from '@/components/layout/page';
import { LoadingState } from '@/components/ui/states';

export default function EditItineraryLoading() {
  return <PageContainer><LoadingState label="Loading itinerary editor" /></PageContainer>;
}
