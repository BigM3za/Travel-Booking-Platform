'use client';
// Owner: Member 3. FLT-01: an administrator creates an airline (name and unique code). A duplicate code is a 409 that
// appears at the top of the form; the list below refreshes after a success.
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { createAirlineSchema } from './flight-schemas';

export function CreateAirlineForm() {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: createAirlineSchema,
    defaultValues: { name: '', code: '' },
    onSubmit: async (values) => {
      await apiClient.post('/airlines', { body: values });
      toast.success(`${values.name} created. Assign a moderator under "New moderator".`);
      form.reset();
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-start">
      <div className="sm:col-span-3">
        <FormError form={form} />
      </div>
      <FormField label="Airline name" error={errorAt(errors, 'name')} required>
        <Input {...form.register('name')} autoComplete="off" maxLength={100} />
      </FormField>
      <FormField label="Code" hint="2-3 letters or digits, e.g. MS" error={errorAt(errors, 'code')} required>
        <Input {...form.register('code')} autoComplete="off" maxLength={3} className="uppercase" />
      </FormField>
      <div className="sm:pt-[1.625rem]">
        <SubmitButton form={form}>Create airline</SubmitButton>
      </div>
    </form>
  );
}
