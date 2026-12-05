'use client';
// Owner: Member 7. ITN-26: itinerary-specific flight search form used until Member 3's reusable form is merged.
import { z } from 'zod';
import { useRouter } from 'next/navigation';
import { Controller } from 'react-hook-form';
import { AirportPicker } from '@/components/ui/pickers';
import { Input, Select } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { FormError, FormField, SubmitButton, useApiForm, errorAt } from '@/components/ui/form';

const schema = z.object({
  from: z.string().regex(/^[A-Z]{3}$/, 'Choose a departure airport'),
  tripType: z.enum(['ONE_WAY', 'ROUND_TRIP']),
  departureDate: z.string(),
  returnDate: z.string(),
  adults: z.coerce.number().int().min(1),
  children: z.coerce.number().int().min(0),
  infants: z.coerce.number().int().min(0),
  cabinClass: z.string(),
}).superRefine((values, context) => {
  if (values.tripType === 'ROUND_TRIP' && values.returnDate && values.departureDate && values.returnDate <= values.departureDate) {
    context.addIssue({ code: 'custom', path: ['returnDate'], message: 'Return must be after departure' });
  }
  if (values.infants > values.adults) context.addIssue({ code: 'custom', path: ['infants'], message: 'Infants cannot outnumber adults' });
});

type Values = z.input<typeof schema>;

export function ItineraryFlightSearchForm({ itineraryId, initial }: { itineraryId: string; initial: Values }) {
  const router = useRouter();
  const form = useApiForm({
    schema,
    defaultValues: initial,
    onSubmit: (values) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(values)) {
        if (value === '' || value === undefined || key === 'returnDate' && values.tripType !== 'ROUND_TRIP') continue;
        query.set(key, String(value));
      }
      router.push(`/itineraries/${itineraryId}/edit?${query.toString()}#flight-search`);
    },
  });
  const tripType = form.watch('tripType');
  return (
    <form onSubmit={form.submit} noValidate className="space-y-3">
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
        <FormField label="Trip type"><Select {...form.register('tripType')}><option value="ONE_WAY">One way</option><option value="ROUND_TRIP">Round trip</option></Select></FormField>
        <FormField label="Cabin"><Select {...form.register('cabinClass')}><option value="">Any cabin</option>{['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].map((cabin) => <option key={cabin} value={cabin}>{cabin.replaceAll('_', ' ').toLowerCase()}</option>)}</Select></FormField>
        <FormField label="Departure date" error={errorAt(form.formState.errors, 'departureDate')} hint="Leave blank to use day 1."><Input type="date" {...form.register('departureDate')} /></FormField>
        {tripType === 'ROUND_TRIP' && <FormField label="Return date" error={errorAt(form.formState.errors, 'returnDate')} hint="Leave blank to use the last itinerary day."><Input type="date" {...form.register('returnDate')} /></FormField>}
      </div>
      <div className="grid grid-cols-3 gap-3">
        <FormField label="Adults"><Input type="number" min={1} {...form.register('adults', { valueAsNumber: true })} /></FormField>
        <FormField label="Children"><Input type="number" min={0} {...form.register('children', { valueAsNumber: true })} /></FormField>
        <FormField label="Infants" error={errorAt(form.formState.errors, 'infants')}><Input type="number" min={0} {...form.register('infants', { valueAsNumber: true })} /></FormField>
      </div>
      <SubmitButton form={form}>Search flights to day 1</SubmitButton>
      <p className="text-xs text-muted">The current itinerary flight endpoint searches airports in the first day’s city.</p>
    </form>
  );
}

export function ClearFlightSearch({ itineraryId }: { itineraryId: string }) {
  const router = useRouter();
  return <Button type="button" variant="secondary" onClick={() => router.push(`/itineraries/${itineraryId}/edit#flight-search`)}>Clear flight search</Button>;
}
