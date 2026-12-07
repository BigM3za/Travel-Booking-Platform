'use client';
// Owner: Member 5. HTL-08: choose the dates (at most 62 nights, the backend's limit) and, on /hotel/availability, the
// room of the status view. It only changes the URL; the server renders the view for it.
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { addDays, isYmd } from '@/lib/format/datetime';
import { MAX_STATUS_NIGHTS, nightsBetween, statusWindowHref, type StatusWindow } from './manage-utils';

const windowSchema = z
  .object({
    from: z.string().refine(isYmd, 'Choose the first night'),
    to: z.string().refine(isYmd, 'Choose the end date'),
    roomId: z.string(),
  })
  .superRefine((v, ctx) => {
    if (!isYmd(v.from) || !isYmd(v.to)) return;
    if (v.to <= v.from) ctx.addIssue({ code: 'custom', path: ['to'], message: 'The end must be after the start' });
    else if (nightsBetween(v.from, v.to) > MAX_STATUS_NIGHTS) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: `At most ${MAX_STATUS_NIGHTS} nights at a time` });
    }
  });

export function StatusWindowForm({
  pathname,
  window,
  rooms,
}: {
  pathname: string;
  window: StatusWindow;
  /** Offer a room filter (the availability page); leave out on a room's own page. */
  rooms?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const form = useApiForm({
    schema: windowSchema,
    defaultValues: { from: window.from, to: window.to, roomId: window.roomId ?? '' },
    onSubmit: async (values) => {
      router.push(statusWindowHref(pathname, { from: values.from, to: values.to, roomId: values.roomId || undefined }));
    },
  });
  const { errors } = form.formState;
  const from = form.watch('from');

  return (
    <form onSubmit={form.submit} noValidate aria-label="Choose dates" className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
      <FormField label="From (first night)" error={errorAt(errors, 'from')} required>
        <Input type="date" {...form.register('from')} />
      </FormField>
      <FormField label="To (day after the last night)" error={errorAt(errors, 'to')} required>
        <Input type="date" min={from ? addDays(from, 1) : undefined} max={from ? addDays(from, MAX_STATUS_NIGHTS) : undefined} {...form.register('to')} />
      </FormField>
      {rooms ? (
        <FormField label="Room" error={errorAt(errors, 'roomId')}>
          <Select {...form.register('roomId')}>
            <option value="">All rooms</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </Select>
        </FormField>
      ) : (
        <span className="hidden sm:block" />
      )}
      <SubmitButton form={form}>Show</SubmitButton>
    </form>
  );
}
