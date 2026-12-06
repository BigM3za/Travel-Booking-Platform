'use client';
// Owner: Member 3. FLT-05: edit the airports and local times of a Scheduled flight. Only the fields that changed are sent.
// The backend refuses airport changes once the flight has a booking (AIRPORTS_LOCKED, shown at the top of the form) and
// notifies the passengers of Confirmed bookings when a time changes.
import { useRouter } from 'next/navigation';
import { Controller } from 'react-hook-form';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { AirportPicker } from '@/components/ui/pickers';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { buildFlightUpdate, type ScheduleValues } from './flight-form-utils';
import { scheduleSchema } from './flight-schemas';

export function FlightScheduleForm({ flightId, initial }: { flightId: string; initial: ScheduleValues }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: scheduleSchema,
    defaultValues: initial,
    onSubmit: async (values) => {
      const changes = buildFlightUpdate(initial, values);
      if (!changes) {
        toast.info('Nothing changed.');
        return;
      }
      await apiClient.patch(`/flights/${flightId}`, { body: changes });
      toast.success('Schedule saved');
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="departureAirport"
          control={form.control}
          render={({ field }) => (
            <FormField
              label="From"
              hint="Airports can't change once the flight has a booking."
              error={errorAt(errors, 'departureAirport')}
              required
            >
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
          hint="Passengers with a confirmed booking are notified when a time changes."
          required
        >
          <Input {...form.register('arrivalLocal')} type="datetime-local" step={60} />
        </FormField>
      </div>
      <SubmitButton form={form}>Save schedule</SubmitButton>
    </form>
  );
}
