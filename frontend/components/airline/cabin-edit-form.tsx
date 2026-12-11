'use client';
// Owner: Member 3. FLT-05: edit one cabin of a Scheduled flight: seats, price and baggage. Only the changed fields are sent.
// The seat total can't go below the seats already booked or on hold (SEATS_BELOW_BOOKED); existing bookings keep their price.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { buildCabinUpdate, cabinFormDefaults, cabinInitial, seatsInUse, type EditableCabin } from './flight-form-utils';
import { cabinSchema } from './flight-schemas';

export function CabinEditForm({ flightId, cabin }: { flightId: string; cabin: EditableCabin }) {
  const router = useRouter();
  const toast = useToast();
  const initial = cabinInitial(cabin);
  const used = seatsInUse(cabin);
  const form = useApiForm({
    schema: cabinSchema,
    defaultValues: cabinFormDefaults(cabin),
    onSubmit: async (values) => {
      const changes = buildCabinUpdate(initial, values);
      if (!changes) {
        toast.info('Nothing changed.');
        return;
      }
      await apiClient.patch(`/flights/${flightId}/cabins/${cabin.id}`, { body: changes });
      toast.success('Cabin saved');
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField
          label="Seats"
          hint={used > 0 ? `At least ${used}: they are booked or on hold.` : undefined}
          error={errorAt(errors, 'seatsTotal')}
          required
        >
          <Input {...form.register('seatsTotal')} inputMode="numeric" />
        </FormField>
        <FormField label={`Price (${PLATFORM_CURRENCY})`} hint="Per adult or child. Existing bookings keep their price." error={errorAt(errors, 'price')} required>
          <Input {...form.register('price')} inputMode="decimal" />
        </FormField>
        <FormField label="Free bags" error={errorAt(errors, 'freeBags')} required>
          <Input {...form.register('freeBags')} inputMode="numeric" />
        </FormField>
        <FormField label="Max kg per bag" error={errorAt(errors, 'maxBagKg')} required>
          <Input {...form.register('maxBagKg')} inputMode="decimal" />
        </FormField>
      </div>
      <SubmitButton form={form} variant="secondary">
        Save cabin
      </SubmitButton>
    </form>
  );
}
