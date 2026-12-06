// Owner: Member 3. FLT-01: the airline moderator's home, where login sends them (this page fixes the 404 after login).
// SSR: private data read with the moderator's cookies on every request. The airline is the ONE airline assigned to
// the account (requireModerator), never taken from the URL; the backend checks the assignment again.
import type { Metadata } from 'next';
import { AirlineLogo } from '@/components/airline/airline-logo';
import { countScheduledFlights, loadAirline } from '@/components/airline/load-airline';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Airline dashboard' };

export default async function AirlineHomePage() {
  const { providerId } = await requireModerator('AIRLINE');
  const result = await loadAirline(providerId);
  if (!result.airline) {
    return (
      <PageContainer>
        <PageHeader title="Airline dashboard" />
        <ErrorState title="We couldn't load your airline" message={result.message} />
      </PageContainer>
    );
  }
  const airline = result.airline;
  const scheduled = await countScheduledFlights(providerId);

  return (
    <PageContainer>
      <PageHeader
        title={airline.name}
        description={
          <>
            Airline code {airline.code}{' '}
            <Badge tone={airline.isActive ? 'success' : 'danger'}>{airline.isActive ? 'Active' : 'Inactive'}</Badge>
          </>
        }
        actions={airline.logo ? <AirlineLogo logo={airline.logo} name={airline.name} /> : undefined}
      />

      {!airline.isActive && (
        <Alert tone="warning" title="Your airline is inactive" className="mb-6">
          Its flights are hidden from search until an administrator reactivates it.
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="flex flex-col gap-3">
          <CardTitle>Airline profile</CardTitle>
          <p className="flex-1 text-sm text-muted">Change the airline name and code, and upload its logo.</p>
          <ButtonLink href="/airline/profile" variant="secondary">
            Edit profile
          </ButtonLink>
        </Card>
        <Card className="flex flex-col gap-3">
          <CardTitle>Policies</CardTitle>
          <p className="flex-1 text-sm text-muted">Set the extra-bag price and the refund tiers travellers see when they book.</p>
          <ButtonLink href="/airline/policies" variant="secondary">
            Edit policies
          </ButtonLink>
        </Card>
        <Card className="flex flex-col gap-3">
          <CardTitle>Flights</CardTitle>
          <p className="flex-1 text-sm text-muted">
            {scheduled === null
              ? 'See every flight of your airline and its bookings.'
              : `${scheduled} scheduled flight${scheduled === 1 ? '' : 's'}. See every flight of your airline and its bookings.`}
          </p>
          <ButtonLink href="/airline/flights" variant="secondary">
            View flights
          </ButtonLink>
        </Card>
      </div>
    </PageContainer>
  );
}
