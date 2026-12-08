import { PageContainer } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

// A malformed id, a missing reservation and another user's reservation all look the same.
export default function ReservationNotFound() {
  return (
    <PageContainer width="narrow">
      <EmptyState
        title="Reservation not found"
        description="This reservation doesn't exist or isn't yours."
        action={<ButtonLink href="/bookings/hotels">My hotel reservations</ButtonLink>}
      />
    </PageContainer>
  );
}
