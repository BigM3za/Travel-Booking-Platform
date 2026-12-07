// Owner: Member 5. HTL-09, HTL-10: the hotel's check-in/out times and cancellation tiers. SSR + client: the server reads
// the saved policies with the moderator's cookies on every request; the editor runs in the browser, replaces the
// policies through the API and refreshes the page. The hotel is the moderator's ONE hotel, never taken from the URL.
import type { Metadata } from 'next';
import { HotelPoliciesForm } from '@/components/hotels/manage/hotel-policies-form';
import { loadMyHotel } from '@/components/hotels/manage/load-hotel';
import { describeTiers } from '@/components/hotels/search-params';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';

export const metadata: Metadata = { title: 'Hotel policies' };

export default async function HotelPoliciesPage() {
  const result = await loadMyHotel();
  const actions = (
    <ButtonLink href="/hotel" variant="secondary">
      Back to dashboard
    </ButtonLink>
  );
  if (!result.hotel) {
    return (
      <PageContainer>
        <PageHeader title="Policies" actions={actions} />
        <ErrorState title="We couldn't load your hotel" message={result.message} />
      </PageContainer>
    );
  }
  const { id, policies } = result.hotel;

  return (
    <PageContainer>
      <PageHeader
        title="Policies"
        description="Travellers see these on your hotel page and accept them when they book."
        actions={actions}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card>
          <HotelPoliciesForm hotelId={id} policies={policies} />
        </Card>
        <Card className="space-y-3">
          <CardTitle>What travellers see now</CardTitle>
          <p className="text-sm">
            Check-in from <span className="font-semibold">{policies.checkInTime}</span>, check-out by{' '}
            <span className="font-semibold">{policies.checkOutTime}</span> (hotel local time).
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
            {describeTiers(policies.cancellationTiers).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-xs text-subtle">
            A booking keeps the policy that applied when it was made, so a change here only affects new bookings.
          </p>
        </Card>
      </div>
    </PageContainer>
  );
}
