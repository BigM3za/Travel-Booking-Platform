import { PageContainer } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

// A malformed id, an unknown type, a missing booking and another user's booking all look the same.
export default function CheckoutNotFound() {
  return (
    <PageContainer width="narrow">
      <EmptyState
        title="Booking not found"
        description="This booking doesn't exist or isn't yours."
        action={<ButtonLink href="/">Back to home</ButtonLink>}
      />
    </PageContainer>
  );
}
