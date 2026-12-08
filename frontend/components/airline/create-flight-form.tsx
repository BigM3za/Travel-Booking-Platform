'use client';
// Owner: Member 3. FLT-03: the moderator creates a flight for the airline. Times are typed in each airport's LOCAL time
// (the backend converts them to UTC). Backend errors (duplicate flight number on that date, arrival before departure,
// departure in the past) appear next to the right field or at the top of the form (GEN-02).
import { useRouter } from 'next/navigation';
import { Controller } from 'react-hook-form';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { AirportPicker } from '@/components/ui/pickers';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { createFlightSchema } from './flight-schemas';

export function CreateFlightForm() {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: createFlightSchema,
    defaultValues: { flightNumber: '', departureAirport: '', arrivalAirport: '', departureLocal: '', arrivalLocal: '' },
    onSubmit: async (values) => {
      const flight = await apiClient.post<{ id: string }>('/flights', { body: values });
      toast.success('Flight created. Now add its cabins and prices.');
      router.push(`/airline/flights/${flight.id}`);
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <FormField
        label="Flight number"
        hint="2-8 letters or digits, for example MS777. It must be unique for your airline on that departure date."
        error={errorAt(errors, 'flightNumber')}
        required
      >
        <Input {...form.register('flightNumber')} autoComplete="off" maxLength={8} className="uppercase sm:max-w-xs" />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="departureAirport"
          control={form.control}
          render={({ field }) => (
            <FormField label="From" error={errorAt(errors, 'departureAirport')} required>
              <AirportPicker {...field} placeholder="Choose an airport" />
            </FormField>
          )}
        />
        <Controller
          name="arrivalAirport"
          control={form.control}
          render={({ field }) => (
            <FormField label="To" error={errorAt(errors, 'arrivalAirport')} required>
              <AirportPicker {...field} placeholder="Choose an airport" />
            </FormField>
          )}
        />
        <FormField
          label="Departs (local time at the departure airport)"
          error={errorAt(errors, 'departureLocal')}
          required
        >
          <Input {...form.register('departureLocal')} type="datetime-local" step={60} />
        </FormField>
        <FormField
          label="Arrives (local time at the arrival airport)"
          error={errorAt(errors, 'arrivalLocal')}
          required
        >
          <Input {...form.register('arrivalLocal')} type="datetime-local" step={60} />
        </FormField>
      </div>

      <SubmitButton form={form}>Create flight</SubmitButton>
    </form>
  );
}
