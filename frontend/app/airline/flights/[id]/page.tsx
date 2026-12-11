// Owner: Member 3. FLT-05, FLT-06, FLT-04: manage one flight: edit airports and local times, edit or add cabins, cancel
// (after a confirmation). SSR + client: the server reads the flight (public details, any status) on every request, never
// cached, because seats change with every booking; the forms run in the browser, call the API and refresh the page.
// Only the moderator's own airline can edit: the backend answers 403 for another airline's flight and 409 once the flight
// is not Scheduled. Private page: no SEO needed.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cabinLabel, flightStatusBadge } from '@/components/airline/airline-utils';
import { AddCabinForm } from '@/components/airline/add-cabin-form';
import { CabinEditForm } from '@/components/airline/cabin-edit-form';
import { CancelFlightButton } from '@/components/airline/cancel-flight-button';
import { FlightScheduleForm } from '@/components/airline/flight-schedule-form';
import {
  availableCabinClasses,
  cabinUsageLine,
  flightEditable,
  isFlightId,
  scheduleInitial,
  type EditableFlight,
} from '@/components/airline/flight-form-utils';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LocalTime, Money } from '@/components/ui/format';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireModerator } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Manage flight' };

export default async function AirlineFlightPage({ params }: PageProps<'/airline/flights/[id]'>) {
  const { providerId } = await requireModerator('AIRLINE');
  const { id } = await params;
  if (!isFlightId(id)) notFound(); // the backend would answer 400

  let flight: EditableFlight;
  try {
    flight = await serverFetch<EditableFlight>(`/flights/${id}`, { notFoundOn404: true });
  } catch (error) {
    if (!isApiError(error)) throw error; // error.tsx
    return (
      <PageContainer>
        <PageHeader title="Manage flight" actions={<ButtonLink href="/airline/flights" variant="secondary">Back to flights</ButtonLink>} />
        <ErrorState title="We couldn't load this flight" message={errorMessage(error)} />
      </PageContainer>
    );
  }
  // Another airline's flight is public data but not ours to edit: show "not found". The backend enforces it anyway.
  if (flight.airline.id && flight.airline.id !== providerId) notFound();

  const editable = flightEditable(flight.status);
  const badge = flightStatusBadge(flight.status);
  const { departure, arrival } = flight;

  return (
    <PageContainer>
      <PageHeader
        title={`Flight ${flight.flightNumber}`}
        description={
          <>
            {departure.airport.code} → {arrival.airport.code}{' '}
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </>
        }
        actions={
          <>
            <ButtonLink href={`/airline/flights/${id}/bookings`} variant="secondary">
              View bookings
            </ButtonLink>
            <ButtonLink href="/airline/flights" variant="secondary">
              Back to flights
            </ButtonLink>
          </>
        }
      />

      {!editable && (
        <Alert tone="info" title={`This flight is ${badge.label.toLowerCase()}`} className="mb-6">
          Only Scheduled flights can be edited or cancelled. You can still see its bookings.
        </Alert>
      )}

      <div className="space-y-6">
        <Card className="space-y-4">
          <CardTitle>Schedule</CardTitle>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">Departs {departure.airport.name} ({departure.airport.code})</dt>
              <dd>
                <LocalTime value={departure.at} timeZone={departure.airport.timezone} />
              </dd>
            </div>
            <div>
              <dt className="text-muted">Arrives {arrival.airport.name} ({arrival.airport.code})</dt>
              <dd>
                <LocalTime value={arrival.at} timeZone={arrival.airport.timezone} />
              </dd>
            </div>
          </dl>
          {editable && (
            <FlightScheduleForm
              key={`${departure.at}|${arrival.at}|${departure.airport.code}|${arrival.airport.code}`}
              flightId={id}
              initial={scheduleInitial(flight)}
            />
          )}
        </Card>

        <section aria-labelledby="cabins-heading" className="space-y-4">
          <h2 id="cabins-heading" className="text-lg font-semibold">
            Cabins and prices
          </h2>
          {flight.cabins.length === 0 && (
            <Alert tone="warning" title="No cabins yet">
              Travellers can&apos;t book this flight until it has at least one cabin with a price.
            </Alert>
          )}
          {flight.cabins.map((cabin) => (
            <Card key={cabin.id} className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <CardTitle>{cabinLabel(cabin.cabinClass)}</CardTitle>
                <p className="text-sm text-muted">
                  <Money amount={cabin.price} currency={PLATFORM_CURRENCY} /> · {cabinUsageLine(cabin)}
                </p>
              </div>
              {editable ? (
                <CabinEditForm
                  key={`${cabin.id}|${cabin.price}|${cabin.seatsTotal}|${cabin.baggage.freeBags}|${cabin.baggage.maxBagKg}`}
                  flightId={id}
                  cabin={cabin}
                />
              ) : (
                <p className="text-sm text-muted">
                  {cabin.baggage.freeBags} free {cabin.baggage.freeBags === 1 ? 'bag' : 'bags'} of up to {cabin.baggage.maxBagKg} kg.
                </p>
              )}
            </Card>
          ))}

          {editable && availableCabinClasses(flight.cabins.map((cabin) => cabin.cabinClass)).length > 0 && (
            <Card className="space-y-3">
              <CardTitle>Add a cabin</CardTitle>
              <AddCabinForm
                key={flight.cabins.map((cabin) => cabin.cabinClass).join('|')}
                flightId={id}
                classes={availableCabinClasses(flight.cabins.map((cabin) => cabin.cabinClass))}
              />
            </Card>
          )}
        </section>

        {editable && (
          <Card className="space-y-3 border-danger/30">
            <CardTitle>Cancel this flight</CardTitle>
            <p className="text-sm text-muted">
              Passengers with a confirmed booking get a full refund and a notification. Unpaid bookings expire.
            </p>
            <div>
              <CancelFlightButton flightId={id} flightNumber={flight.flightNumber} />
            </div>
          </Card>
        )}
      </div>
    </PageContainer>
  );
}
