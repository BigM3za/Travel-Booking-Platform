// Owner: Member 3. FLT-08, FLT-09: the airline's baggage and cancellation policies. SSR + client: the server reads the saved
// policies with the moderator's cookies on every request (never cached); the two editors run in the browser, replace the
// policy through the API and refresh the page. The airline is the moderator's ONE airline, never taken from the URL.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { Metadata } from 'next';
import { BaggagePolicyForm } from '@/components/airline/baggage-policy-form';
import { CancellationPolicyForm } from '@/components/airline/cancellation-policy-form';
import { describeRefundTiers, toBaggageForm, toTiersForm } from '@/components/airline/airline-utils';
import { loadAirline } from '@/components/airline/load-airline';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Money } from '@/components/ui/format';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Airline policies' };

export default async function AirlinePoliciesPage() {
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
        <PageHeader title="Policies" actions={actions} />
        <ErrorState title="We couldn't load your airline" message={result.message} />
      </PageContainer>
    );
  }
  const { id, baggagePolicy, cancellationPolicy } = result.airline;

  return (
    <PageContainer>
      <PageHeader
        title="Policies"
        description="Travellers see these on the flight page and accept them when they book."
        actions={actions}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <CardTitle>Extra baggage</CardTitle>
          <p className="text-sm text-muted">
            {baggagePolicy ? (
              <>
                Now: <Money amount={baggagePolicy.extraBagPrice} currency={PLATFORM_CURRENCY} /> per extra bag, up to {baggagePolicy.maxExtraBags} per
                passenger.
              </>
            ) : (
              'No baggage policy saved yet.'
            )}
          </p>
          <BaggagePolicyForm airlineId={id} initial={toBaggageForm(baggagePolicy)} />
        </Card>

        <Card className="space-y-4">
          <CardTitle>Cancellation and refunds</CardTitle>
          {cancellationPolicy ? (
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              {describeRefundTiers(cancellationPolicy.tiers).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">No cancellation policy saved yet.</p>
          )}
          <p className="text-xs text-subtle">
            The tier with the most days that still applies wins. Saving replaces the whole list.
          </p>
          <CancellationPolicyForm airlineId={id} initialTiers={toTiersForm(cancellationPolicy?.tiers)} />
        </Card>
      </div>
    </PageContainer>
  );
}
