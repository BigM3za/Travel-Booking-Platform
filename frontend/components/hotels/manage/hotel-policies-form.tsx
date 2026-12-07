'use client';
// Owner: Member 5. HTL-09, HTL-10: the hotel's check-in and check-out times and its cancellation tiers
// (PUT /api/hotels/:id/policies replaces them). Each tier is "N days or more before check-in: P% refund"; the tier with
// the most days that still applies wins (the FLT-09 rule). Rows can be added and removed freely: nothing is sent until
// "Save", so removing a row is not a destructive action. Bookings keep the policy they were made under.
import { useRouter } from 'next/navigation';
import { useFieldArray } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import type { HotelPolicies } from '../types';
import { MAX_TIERS, hotelPoliciesSchema } from './manage-utils';

export function HotelPoliciesForm({ hotelId, policies }: { hotelId: string; policies: HotelPolicies }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: hotelPoliciesSchema,
    defaultValues: {
      checkInTime: policies.checkInTime,
      checkOutTime: policies.checkOutTime,
      cancellationTiers: [...policies.cancellationTiers]
        .sort((a, b) => b.daysBefore - a.daysBefore)
        .map((t) => ({ daysBefore: String(t.daysBefore), refundPercent: String(t.refundPercent) })),
    },
    onSubmit: async (values) => {
      await apiClient.put(`/hotels/${hotelId}/policies`, { body: values });
      toast.success('Policies saved');
      router.refresh();
    },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'cancellationTiers' });
  const { errors } = form.formState;
  const listError = errorAt(errors, 'cancellationTiers') ?? errorAt(errors, 'cancellationTiers.root');

  return (
    <form onSubmit={form.submit} noValidate aria-label="Hotel policies" className="space-y-6">
      <FormError form={form} />
      <fieldset className="space-y-3">
        <legend className="font-semibold">Check-in and check-out (hotel local time)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Check-in from" error={errorAt(errors, 'checkInTime')} required>
            <Input type="time" {...form.register('checkInTime')} />
          </FormField>
          <FormField label="Check-out by" error={errorAt(errors, 'checkOutTime')} required>
            <Input type="time" {...form.register('checkOutTime')} />
          </FormField>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="font-semibold">Cancellation tiers</legend>
        <p className="text-sm text-muted">
          A traveller who cancels gets the refund of the tier with the most days that still applies. With no tiers, cancelling
          gives no refund.
        </p>
        {listError && (
          <p role="alert" className="text-sm text-danger">
            {listError}
          </p>
        )}
        {fields.length === 0 ? (
          <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">
            No tiers: travellers get no refund when they cancel.
          </p>
        ) : (
          <ul className="space-y-3">
            {fields.map((field, index) => (
              <li key={field.id} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <FormField label="Days before check-in (or more)" error={errorAt(errors, `cancellationTiers.${index}.daysBefore`)} required>
                  <Input {...form.register(`cancellationTiers.${index}.daysBefore` as const)} inputMode="numeric" placeholder="7" />
                </FormField>
                <FormField label="Refund (%)" error={errorAt(errors, `cancellationTiers.${index}.refundPercent`)} required>
                  <Input {...form.register(`cancellationTiers.${index}.refundPercent` as const)} inputMode="decimal" placeholder="50" />
                </FormField>
                <Button variant="secondary" onClick={() => remove(index)} aria-label={`Remove tier ${index + 1}`}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button
          variant="secondary"
          disabled={fields.length >= MAX_TIERS}
          onClick={() => append({ daysBefore: '', refundPercent: '' })}
        >
          Add a tier
        </Button>
      </fieldset>

      <SubmitButton form={form}>Save policies</SubmitButton>
    </form>
  );
}
