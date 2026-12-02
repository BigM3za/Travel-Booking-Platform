import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

export default function NotFound() {
  return <PageContainer><PageHeader title="Itinerary not found" /><EmptyState title="This itinerary isn't available" description="It may have been deleted or belong to another traveller." action={<ButtonLink href="/itineraries">Back to my itineraries</ButtonLink>} /></PageContainer>;
}
