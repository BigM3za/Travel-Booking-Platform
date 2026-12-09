import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

export default function AirlineFlightNotFound() {
  return (
    <PageContainer>
      <PageHeader title="Flight not found" />
      <EmptyState
        title="We couldn't find this flight"
        description="It may not exist, or it belongs to another airline."
        action={<ButtonLink href="/airline/flights">Back to my flights</ButtonLink>}
      />
    </PageContainer>
  );
}
