// Owner: Member 3. /flights/[id] for a flight that doesn't exist (GEN-04).
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';

export default function NotFound() {
  return (
    <PageContainer>
      <PageHeader title="Flight not found" description="This flight doesn't exist or the link is wrong." />
      <ButtonLink href="/flights">Search flights</ButtonLink>
    </PageContainer>
  );
}
