// Owner: Member 3. FLT-03: create a flight. SSR + client: the server only checks the role and reads the moderator's
// airline (to warn when it is inactive); the form runs in the browser and calls the API. The airline is the moderator's
// ONE airline, never taken from the URL. Private page: no SEO needed.
import type { Metadata } from 'next';
import { CreateFlightForm } from '@/components/airline/create-flight-form';
import { loadAirline } from '@/components/airline/load-airline';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'New flight' };

export default async function NewFlightPage() {
  const { providerId } = await requireModerator('AIRLINE');
  const result = await loadAirline(providerId);
  const actions = (
    <ButtonLink href="/airline/flights" variant="secondary">
      Back to flights
    </ButtonLink>
  );

  if (!result.airline) {
    return (
      <PageContainer>
        <PageHeader title="New flight" actions={actions} />
        <ErrorState title="We couldn't load your airline" message={result.message} />
      </PageContainer>
    );
  }

  return (
    <PageContainer width="narrow">
      <PageHeader
        title="New flight"
        description={`A flight of ${result.airline.name}. You add its cabins and prices on the next page.`}
        actions={actions}
      />
      {!result.airline.isActive && (
        <Alert tone="warning" title="Your airline is inactive" className="mb-6">
          You can&apos;t create flights until an administrator reactivates it.
        </Alert>
      )}
      <Card>
        <CreateFlightForm />
      </Card>
    </PageContainer>
  );
}
