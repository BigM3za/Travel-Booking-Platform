import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { PageContainer } from '@/components/layout/page';

export default function FlightBookingNotFound() {
  return (
    <PageContainer>
      <EmptyState
        title="Booking not found"
        description="This flight booking does not exist or belongs to another account."
        action={<ButtonLink href="/bookings/flights">Back to my flight bookings</ButtonLink>}
      />
    </PageContainer>
  );
}
