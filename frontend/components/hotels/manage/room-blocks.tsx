'use client';
// Owner: Member 5. HTL-06: block dates of a room (PATCH .../availability with BLOCK) and lift a block (UNBLOCK). The
// backend refuses a block over a booked, held or already blocked night (409 DATES_NOT_FREE) and nothing is blocked
// then. The blocks listed are the ones in the window shown, read from the status view (GET .../availability).
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { DateOnly } from '@/components/ui/format';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { addDays } from '@/lib/format/datetime';
import { blockSchema, type BlockSpan } from './manage-utils';

export function RoomBlocks({
  hotelId,
  roomId,
  blocks,
  today,
  windowLabel,
}: {
  hotelId: string;
  roomId: string;
  blocks: BlockSpan[];
  today: string;
  windowLabel: ReactNode;
}) {
  const router = useRouter();
  const toast = useToast();
  const path = `/hotels/${hotelId}/rooms/${roomId}/availability`;
  const form = useApiForm({
    schema: blockSchema(today),
    defaultValues: { startDate: today, endDate: addDays(today, 1) },
    onSubmit: async (values) => {
      await apiClient.patch(path, { body: { action: 'BLOCK', ...values } });
      toast.success('Dates blocked');
      form.reset({ startDate: today, endDate: addDays(today, 1) });
      router.refresh();
    },
  });
  const { errors } = form.formState;
  const start = form.watch('startDate');

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Blocks between {windowLabel}:</p>
      {blocks.length === 0 ? (
        <p className="rounded-md border border-dashed border-border-strong px-4 py-4 text-center text-sm text-muted">
          No blocked dates in this period.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {blocks.map((block) => (
            <li key={`${block.blockId}-${block.startDate}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-medium">
                  <DateOnly value={block.startDate} /> to <DateOnly value={block.endDate} />
                </p>
                <p className="text-sm text-muted">
                  {block.nights} {block.nights === 1 ? 'night' : 'nights'} blocked
                </p>
              </div>
              <ConfirmButton
                size="sm"
                variant="secondary"
                title="Lift this block?"
                description="The whole block is lifted, including any nights outside the period shown, and those nights can be booked again."
                confirmLabel="Lift block"
                tone="primary"
                successMessage="Block lifted"
                onConfirm={async () => {
                  await apiClient.patch(path, { body: { action: 'UNBLOCK', blockId: block.blockId } });
                  router.refresh();
                }}
              >
                Lift block
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={form.submit} noValidate aria-label="Block dates" className="space-y-3 rounded-lg border border-border p-4">
        <h3 className="font-semibold">Block dates</h3>
        <p className="text-sm text-muted">For maintenance or private use. Refused if a night is booked or held.</p>
        <FormError form={form} />
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="First night" error={errorAt(errors, 'startDate')} required>
            <Input type="date" min={today} {...form.register('startDate')} />
          </FormField>
          <FormField label="Until (check-out day)" error={errorAt(errors, 'endDate')} hint="The day after the last blocked night." required>
            <Input type="date" min={start ? addDays(start, 1) : today} {...form.register('endDate')} />
          </FormField>
        </div>
        <SubmitButton form={form}>Block dates</SubmitButton>
      </form>
    </div>
  );
}
