'use client';
// Owner: Member 3. FLT-01: the moderator edits the airline's name and code. Backend errors (a duplicate code is
// 409) appear next to the field or at the top of the form (GEN-02).
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { airlineProfileSchema } from './airline-schemas';

export function AirlineProfileForm({ airline }: { airline: { id: string; name: string; code: string } }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: airlineProfileSchema,
    defaultValues: { name: airline.name, code: airline.code },
    onSubmit: async (values) => {
      await apiClient.patch(`/airlines/${airline.id}`, { body: values });
      toast.success('Airline saved');
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <FormField label="Airline name" error={errorAt(errors, 'name')} required>
        <Input {...form.register('name')} autoComplete="off" maxLength={100} />
      </FormField>
      <FormField label="Airline code" hint="2-3 letters or digits, for example MS. It must be unique." error={errorAt(errors, 'code')} required>
        <Input {...form.register('code')} autoComplete="off" maxLength={3} className="uppercase" />
      </FormField>
      <SubmitButton form={form}>Save airline</SubmitButton>
    </form>
  );
}
