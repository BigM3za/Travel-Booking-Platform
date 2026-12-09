'use client';
// Owner: Member 5. HTL-04, HTL-05: a room's bookable date ranges. Add (POST .../availability), change or remove
// (PATCH .../availability with UPDATE_RANGE or REMOVE_RANGE). Dates are like check-in and check-out: the start is the
// first bookable night and the end the day after the last one. The backend refuses overlapping ranges (409
// RANGE_OVERLAP; a range that touches another is merged) and taking out nights with a reservation (409
// RANGE_HAS_RESERVATIONS). Removing asks first (GEN-03).
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { DateOnly } from '@/components/ui/format';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { addDays } from '@/lib/format/datetime';
import type { AvailabilityRange } from '../types';
import { nightsBetween, rangeSchema } from './manage-utils';

function RangeForm({
  label,
  initial,
  submitLabel,
  onSave,
  onCancel,
}: {
  label: string;
  initial: { startDate: string; endDate: string };
  submitLabel: string;
  onSave: (values: { startDate: string; endDate: string }) => Promise<void>;
  onCancel?: () => void;
}) {
  const form = useApiForm({ schema: rangeSchema, defaultValues: initial, onSubmit: onSave });
  const { errors } = form.formState;
  const start = form.watch('startDate');
  return (
    <form onSubmit={form.submit} noValidate aria-label={label} className="space-y-3">
      <FormError form={form} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="First night" error={errorAt(errors, 'startDate')} required>
          <Input type="date" {...form.register('startDate')} />
        </FormField>
        <FormField label="Until (check-out day)" error={errorAt(errors, 'endDate')} hint="The day after the last bookable night." required>
          <Input type="date" min={start ? addDays(start, 1) : undefined} {...form.register('endDate')} />
        </FormField>
      </div>
      <div className="flex flex-wrap gap-2">
        <SubmitButton form={form}>{submitLabel}</SubmitButton>
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function AvailabilityRanges({
  hotelId,
  roomId,
  ranges,
  today,
}: {
  hotelId: string;
  roomId: string;
  ranges: AvailabilityRange[];
  today: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<string>();
  const path = `/hotels/${hotelId}/rooms/${roomId}/availability`;

  return (
    <div className="space-y-4">
      {ranges.length === 0 ? (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">
          No bookable dates yet: travellers can&apos;t book this room. Add a date range below.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {ranges.map((range) => (
            <li key={range.id} className="p-4">
              {editing === range.id ? (
                <RangeForm
                  label="Change date range"
                  initial={{ startDate: range.startDate, endDate: range.endDate }}
                  submitLabel="Save dates"
                  onCancel={() => setEditing(undefined)}
                  onSave={async (values) => {
                    await apiClient.patch(path, { body: { action: 'UPDATE_RANGE', rangeId: range.id, ...values } });
                    toast.success('Dates saved');
                    setEditing(undefined);
                    router.refresh();
                  }}
                />
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium">
                      <DateOnly value={range.startDate} /> to <DateOnly value={range.endDate} />
                    </p>
                    <p className="text-sm text-muted">
                      {nightsBetween(range.startDate, range.endDate)} nights
                      {range.endDate <= today && ' · in the past'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="secondary" size="sm" onClick={() => setEditing(range.id)}>
                      Change
                    </Button>
                    <ConfirmButton
                      size="sm"
                      title="Remove these dates?"
                      description="The room can't be booked on these nights any more. This is refused if a night has a Confirmed or Pending Payment reservation."
                      confirmLabel="Remove dates"
                      successMessage="Dates removed"
                      onConfirm={async () => {
                        await apiClient.patch(path, { body: { action: 'REMOVE_RANGE', rangeId: range.id } });
                        router.refresh();
                      }}
                    >
                      Remove
                    </ConfirmButton>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="rounded-lg border border-border p-4">
        <h3 className="mb-3 font-semibold">Add bookable dates</h3>
        <RangeForm
          key={ranges.length}
          label="Add bookable dates"
          initial={{ startDate: today, endDate: addDays(today, 30) }}
          submitLabel="Add dates"
          onSave={async (values) => {
            await apiClient.post(path, { body: values });
            toast.success('Dates added');
            router.refresh();
          }}
        />
      </div>
    </div>
  );
}
