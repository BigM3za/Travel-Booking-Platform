'use client';
// Owner: Member 1. Home page hotel search (GEN-15): checks the search in the browser, then opens Member 5's
// /hotels results page with the backend's query names (lib/search.ts, A-66). Searching needs no login.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { errorAt, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { CityPicker, CountryPicker } from '@/components/ui/pickers';
import { useToday } from '@/components/ui/use-today';
import { addDays, todayIn } from '@/lib/format/datetime';
import { hotelSearchHref, hotelSearchSchema, type HotelSearchValues } from '@/lib/search';

type HotelResolver = Resolver<HotelSearchValues>;

// "Today" is read when the form is checked, not when the page was built.
const resolver: HotelResolver = (values, context, options) =>
  (zodResolver(hotelSearchSchema(todayIn())) as unknown as HotelResolver)(values, context, options);

export function HotelSearchForm() {
  const router = useRouter();
  const today = useToday();
  const form = useForm<HotelSearchValues>({
    resolver,
    mode: 'onTouched',
    defaultValues: { countryCode: '', cityId: '', checkIn: '', checkOut: '', guests: 2, rooms: 1 },
  });
  const { errors, isSubmitting } = form.formState;
  const countryCode = useWatch({ control: form.control, name: 'countryCode' });
  const checkIn = useWatch({ control: form.control, name: 'checkIn' });

  const submit = form.handleSubmit((values) => router.push(hotelSearchHref(values)));

  return (
    <form onSubmit={submit} noValidate aria-label="Search hotels" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="countryCode"
          control={form.control}
          render={({ field }) => (
            <FormField label="Country" error={errorAt(errors, 'countryCode')}>
              <CountryPicker
                {...field}
                placeholder="Anywhere"
                onChange={(event) => {
                  field.onChange(event);
                  form.setValue('cityId', ''); // a city of the previous country no longer fits
                }}
              />
            </FormField>
          )}
        />
        <Controller
          name="cityId"
          control={form.control}
          render={({ field }) => (
            <FormField
              label="City"
              error={errorAt(errors, 'cityId')}
              hint={countryCode ? undefined : 'Choose a country first, or search everywhere.'}
            >
              <CityPicker {...field} countryCode={countryCode} placeholder="Any city" disabled={!countryCode} />
            </FormField>
          )}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Check-in" error={errorAt(errors, 'checkIn')} required>
          <Input type="date" min={today} {...form.register('checkIn')} />
        </FormField>
        <FormField label="Check-out" error={errorAt(errors, 'checkOut')} required>
          <Input type="date" min={checkIn ? addDays(checkIn, 1) : today} {...form.register('checkOut')} />
        </FormField>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
        <FormField label="Guests" error={errorAt(errors, 'guests')}>
          <Input type="number" inputMode="numeric" min={1} step={1} {...form.register('guests', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Rooms" error={errorAt(errors, 'rooms')}>
          <Input type="number" inputMode="numeric" min={1} step={1} {...form.register('rooms', { valueAsNumber: true })} />
        </FormField>
      </div>

      <Button type="submit" loading={isSubmitting} className="w-full sm:w-auto">
        Search hotels
      </Button>
    </form>
  );
}
