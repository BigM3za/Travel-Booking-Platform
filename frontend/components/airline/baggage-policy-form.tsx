'use client';
// Owner: Member 3. FLT-08: the airline's extra-bag price and the most extra bags per passenger (PUT replaces both).
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { baggagePolicySchema } from './airline-schemas';

export function BaggagePolicyForm({
  airlineId,
  initial,
}: {
  airlineId: string;
  initial: { extraBagPrice: string; maxExtraBags: string };
}) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: baggagePolicySchema,
    defaultValues: initial,
    onSubmit: async (values) => {
      await apiClient.put(`/airlines/${airlineId}/baggage-policy`, { body: values });
      toast.success('Baggage policy saved');
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      <FormField label={`Price per extra bag (${PLATFORM_CURRENCY})`} error={errorAt(errors, 'extraBagPrice')} required>
        <Input {...form.register('extraBagPrice')} inputMode="decimal" placeholder="25" />
      </FormField>
      <FormField
        label="Most extra bags per passenger"
        hint="Use 0 to sell no extra bags."
        error={errorAt(errors, 'maxExtraBags')}
        required
      >
        <Input {...form.register('maxExtraBags')} inputMode="numeric" placeholder="2" />
      </FormField>
      <SubmitButton form={form}>Save baggage policy</SubmitButton>
    </form>
  );
}
