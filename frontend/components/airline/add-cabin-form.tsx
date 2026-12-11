'use client';
// Owner: Member 3. FLT-04: add a cabin to a Scheduled flight. Only the classes the flight does not have yet are offered
// (each class once per flight; the backend answers 409 CABIN_CLASS_EXISTS if two tabs race).
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { cabinLabel } from './airline-utils';
import type { CabinClassName } from './flight-form-utils';
import { addCabinSchema } from './flight-schemas';

export function AddCabinForm({ flightId, classes }: { flightId: string; classes: CabinClassName[] }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: addCabinSchema,
    defaultValues: { cabinClass: '', seatsTotal: '', price: '', freeBags: '1', maxBagKg: '23' },
    onSubmit: async (values) => {
      await apiClient.post(`/flights/${flightId}/cabins`, { body: values });
      toast.success(`${cabinLabel(values.cabinClass)} cabin added`);
      form.reset();
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <FormField label="Cabin class" error={errorAt(errors, 'cabinClass')} required>
          <Select {...form.register('cabinClass')}>
            <option value="">Choose a class</option>
            {classes.map((cabinClass) => (
              <option key={cabinClass} value={cabinClass}>
                {cabinLabel(cabinClass)}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Seats" error={errorAt(errors, 'seatsTotal')} required>
          <Input {...form.register('seatsTotal')} inputMode="numeric" placeholder="180" />
        </FormField>
        <FormField label={`Price (${PLATFORM_CURRENCY})`} error={errorAt(errors, 'price')} required>
          <Input {...form.register('price')} inputMode="decimal" placeholder="250" />
        </FormField>
        <FormField label="Free bags" error={errorAt(errors, 'freeBags')} required>
          <Input {...form.register('freeBags')} inputMode="numeric" />
        </FormField>
        <FormField label="Max kg per bag" error={errorAt(errors, 'maxBagKg')} required>
          <Input {...form.register('maxBagKg')} inputMode="decimal" />
        </FormField>
      </div>
      <SubmitButton form={form}>Add cabin</SubmitButton>
    </form>
  );
}
