import { EmptyState } from '@/components/ui/states';
import { PageContainer } from '@/components/layout/page';

export default function AirlineFlightNotFound() {
  return (
    <PageContainer>
      <EmptyState title="Flight not found" description="There is no flight at this address. Check the link and try again." />
    </PageContainer>
  );
}
