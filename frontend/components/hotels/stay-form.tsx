'use client';
// Owner: Member 5. The hotel page's dates and guests (HTL-02, HTL-15). Submitting opens the same page with the
// stay in the URL, so the server lists the rooms free for it; the backend checks the dates again.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { errorAt, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToday } from '@/components/ui/use-today';
import { addDays, todayIn } from '@/lib/format/datetime';
import { hotelPageHref, stayFormSchema, type Stay, type StayFormValues } from './search-params';

type FormResolver = Resolver<StayFormValues>;

export function StayForm({ hotelId, stay }: { hotelId: string; stay?: Stay }) {
  const router = useRouter();
  const today = useToday();
  const resolver: FormResolver = (values, context, options) =>
    (zodResolver(stayFormSchema(todayIn())) as unknown as FormResolver)(values, context, options);
  const form = useForm<StayFormValues>({
    resolver,
    mode: 'onTouched',
    defaultValues: { checkIn: stay?.checkIn ?? '', checkOut: stay?.checkOut ?? '', guests: stay?.guests ?? 2 },
  });
  const { errors, isSubmitting } = form.formState;
  const checkIn = useWatch({ control: form.control, name: 'checkIn' });

  const submit = form.handleSubmit((values) =>
    // scroll: false keeps the visitor at the rooms list instead of jumping to the top.
    router.push(`${hotelPageHref(hotelId, { ...values, rooms: stay?.rooms })}#rooms`, { scroll: false }),
  );

  return (
    <form onSubmit={submit} noValidate aria-label="Choose your stay" className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem_auto] sm:items-end">
      <FormField label="Check-in" error={errorAt(errors, 'checkIn')} required>
        <Input type="date" min={today} {...form.register('checkIn')} />
      </FormField>
      <FormField label="Check-out" error={errorAt(errors, 'checkOut')} required>
        <Input type="date" min={checkIn ? addDays(checkIn, 1) : today} {...form.register('checkOut')} />
      </FormField>
      <FormField label="Guests" error={errorAt(errors, 'guests')}>
        <Input type="number" inputMode="numeric" min={1} step={1} {...form.register('guests', { valueAsNumber: true })} />
      </FormField>
      <Button type="submit" loading={isSubmitting} className="sm:mb-px">
        {stay ? 'Update' : 'Check availability'}
      </Button>
    </form>
  );
}
