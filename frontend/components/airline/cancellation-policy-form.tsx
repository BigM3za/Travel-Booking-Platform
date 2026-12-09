'use client';
// Owner: Member 3. FLT-09: the airline's refund tiers. Saving replaces the whole list; an empty list means no refund.
// Rows can be added and removed freely: nothing is sent until "Save", so removing a row is not a destructive action.
import { useRouter } from 'next/navigation';
import { useFieldArray } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { cancellationPolicySchema } from './airline-schemas';
import type { TierFormValue } from './airline-utils';

const MAX_TIERS = 20;

export function CancellationPolicyForm({ airlineId, initialTiers }: { airlineId: string; initialTiers: TierFormValue[] }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: cancellationPolicySchema,
    defaultValues: { tiers: initialTiers },
    onSubmit: async ({ tiers }) => {
      await apiClient.put(`/airlines/${airlineId}/cancellation-policy`, { body: { tiers } });
      toast.success('Cancellation policy saved');
      router.refresh();
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'tiers' });
  const { errors } = form.formState;
  const listError = errorAt(errors, 'tiers') ?? errorAt(errors, 'tiers.root');

  return (
    <form onSubmit={form.submit} noValidate className="space-y-4">
      <FormError form={form} />
      {listError && (
        <p role="alert" className="text-sm text-danger">
          {listError}
        </p>
      )}

      {fields.length === 0 ? (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">
          No tiers: travellers get no refund when they cancel. Add a tier to offer one.
        </p>
      ) : (
        <ul className="space-y-4">
          {fields.map((field, index) => (
            <li key={field.id} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <FormField label="Days before departure (or more)" error={errorAt(errors, `tiers.${index}.daysBefore`)} required>
                <Input {...form.register(`tiers.${index}.daysBefore` as const)} inputMode="numeric" placeholder="7" />
              </FormField>
              <FormField label="Refund (%)" error={errorAt(errors, `tiers.${index}.refundPercent`)} required>
                <Input {...form.register(`tiers.${index}.refundPercent` as const)} inputMode="decimal" placeholder="50" />
              </FormField>
              <Button variant="secondary" onClick={() => remove(index)} aria-label={`Remove tier ${index + 1}`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          disabled={fields.length >= MAX_TIERS}
          onClick={() => append({ daysBefore: '', refundPercent: '' })}
        >
          Add a tier
        </Button>
        <SubmitButton form={form}>Save cancellation policy</SubmitButton>
      </div>
    </form>
  );
}
