'use client';
// Owner: Member 7. ITN-26: the itinerary supplies the route; Member 3 supplies the flight filters and results.
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Controller } from 'react-hook-form';
import { z } from 'zod';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { AirportPicker } from '@/components/ui/pickers';

const schema = z.object({
  from: z.string().regex(/^[A-Z]{3}$/, 'Choose a departure airport'),
  tripType: z.enum(['ONE_WAY', 'ROUND_TRIP']),
  departureDate: z.string(),
  returnDate: z.string(),
}).superRefine((values, context) => {
  if (values.tripType === 'ROUND_TRIP' && values.returnDate && values.departureDate && values.returnDate < values.departureDate) {
    context.addIssue({ code: 'custom', path: ['returnDate'], message: 'Return cannot be before departure' });
  }
});

type Route = z.input<typeof schema>;
const routeFields = ['from', 'tripType', 'departureDate', 'returnDate'] as const;

export function ItineraryFlightRouteForm({ pathname, initial, keep, serverErrors }: {
  pathname: string;
  initial: Route;
  keep: Record<string, string>;
  serverErrors?: Record<string, string[]>;
}) {
  const router = useRouter();
  const form = useApiForm({
    schema,
    defaultValues: initial,
    onSubmit: (values) => {
      const query = new URLSearchParams(keep);
      for (const [key, value] of Object.entries(values)) {
        if (value && (key !== 'returnDate' || values.tripType === 'ROUND_TRIP')) query.set(key, value);
      }
      router.push(`${pathname}?${query}#flight-search`);
    },
  });
  const { setError } = form;
  useEffect(() => {
    for (const field of routeFields) {
      const message = serverErrors?.[field]?.[0];
      if (message) setError(field, { type: 'server', message });
    }
  }, [serverErrors, setError]);
  const roundTrip = form.watch('tripType') === 'ROUND_TRIP';
  return (
    <form onSubmit={form.submit} noValidate aria-label="Itinerary flight route" className="space-y-3">
      <FormError form={form} />
      <Controller
        name="from"
        control={form.control}
        render={({ field }) => (
          <FormField label="Departure airport" error={errorAt(form.formState.errors, 'from')} required>
            <AirportPicker {...field} placeholder="Choose an airport" />
          </FormField>
        )}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Trip type" error={errorAt(form.formState.errors, 'tripType')}>
          <Select {...form.register('tripType')}><option value="ONE_WAY">One way</option><option value="ROUND_TRIP">Round trip</option></Select>
        </FormField>
        <FormField label="Departure date" error={errorAt(form.formState.errors, 'departureDate')} hint="Leave blank to use day 1."><Input type="date" {...form.register('departureDate')} /></FormField>
        {roundTrip && <FormField label="Return date" error={errorAt(form.formState.errors, 'returnDate')} hint="Leave blank to use the last itinerary day."><Input type="date" {...form.register('returnDate')} /></FormField>}
      </div>
      <SubmitButton form={form}>Search flights to day 1</SubmitButton>
    </form>
  );
}
