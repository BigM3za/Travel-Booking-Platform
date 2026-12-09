// Owner: Member 3. FLT-01, GEN-08: the airline's name, code and logo. SSR + client: the server reads the current airline
// with the moderator's cookies on every request (never cached); the forms and the logo upload run in the browser and
// then refresh the page. The airline is the moderator's ONE airline, never taken from the URL.
import type { Metadata } from 'next';
import { AirlineLogo } from '@/components/airline/airline-logo';
import { AirlineLogoUpload } from '@/components/airline/airline-logo-upload';
import { AirlineProfileForm } from '@/components/airline/airline-profile-form';
import { loadAirline } from '@/components/airline/load-airline';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Airline profile' };

export default async function AirlineProfilePage() {
  const { providerId } = await requireModerator('AIRLINE');
  const result = await loadAirline(providerId);
  const actions = (
    <ButtonLink href="/airline" variant="secondary">
      Back to dashboard
    </ButtonLink>
  );
  if (!result.airline) {
    return (
      <PageContainer>
        <PageHeader title="Airline profile" actions={actions} />
        <ErrorState title="We couldn't load your airline" message={result.message} />
      </PageContainer>
    );
  }
  const airline = result.airline;

  return (
    <PageContainer>
      <PageHeader title="Airline profile" description="The name and code travellers see on flights." actions={actions} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle className="mb-4">Name and code</CardTitle>
          <AirlineProfileForm airline={airline} />
        </Card>
        <Card className="space-y-4">
          <CardTitle>Logo</CardTitle>
          {airline.logo ? (
            <AirlineLogo logo={airline.logo} name={airline.name} />
          ) : (
            <p className="text-sm text-muted">No logo yet. Flights show the airline code until you upload one.</p>
          )}
          <AirlineLogoUpload airlineId={airline.id} hasLogo={!!airline.logo} />
        </Card>
      </div>
    </PageContainer>
  );
}
