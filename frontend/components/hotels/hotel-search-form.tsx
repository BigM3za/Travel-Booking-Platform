'use client';
// Owner: Member 5. The hotel search card (HTL-11, HTL-12): destination, dates, guests, rooms, price and rating
// filters, and sort. It checks what the backend checks, then opens the results URL: the search state lives in
// the URL, so the results page is server-rendered and shareable.
//
// Embeddable (ITN-25, Member 7):
//   <HotelSearchForm initial={readHotelSearch(params)} />                                   // /hotels
//   <HotelSearchForm initial={state} variant="filters" pathname={`/itineraries/${id}`} keep={{ group: '2' }} />
// The "filters" variant leaves out the destination and dates, which come from the itinerary's city group.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { errorAt, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { CityPicker, CountryPicker } from '@/components/ui/pickers';
import { useToday } from '@/components/ui/use-today';
import { referenceData } from '@/lib/api/reference';
import { addDays, todayIn } from '@/lib/format/datetime';
import {
  formValuesFrom,
  HOTEL_SORTS,
  SEARCH_FIELDS,
  hotelResultsHref,
  hotelSearchFormSchema,
  MAX_ROOMS,
  MIN_RATINGS,
  stateFromForm,
  type HotelSearchFormValues,
  type HotelSearchState,
  type SearchField,
} from './search-params';

type FormResolver = Resolver<HotelSearchFormValues>;

export interface HotelSearchFormProps {
  /** The current search, usually readHotelSearch(searchParams). */
  initial: HotelSearchState;
  /** Where the results are shown. Default: /hotels. */
  pathname?: string;
  /** Extra URL parameters to keep, e.g. Member 7's { group: '2' }. */
  keep?: Record<string, string>;
  /** "full" (default) or "filters": no destination and dates. */
  variant?: 'full' | 'filters';
  /** The backend's field errors for this search (ApiError.fieldErrors), shown next to the fields (GEN-02). */
  serverErrors?: Record<string, string[]>;
}

export function HotelSearchForm({ initial, pathname = '/hotels', keep, variant = 'full', serverErrors }: HotelSearchFormProps) {
  const router = useRouter();
  const today = useToday();
  const withStay = variant === 'full';
  // "Today" is read when the form is checked, not when the page was rendered.
  const resolver: FormResolver = (values, context, options) =>
    (zodResolver(hotelSearchFormSchema(todayIn(), withStay)) as unknown as FormResolver)(values, context, options);

  const form = useForm<HotelSearchFormValues>({ resolver, mode: 'onTouched', defaultValues: formValuesFrom(initial) });
  const { errors, isSubmitting } = form.formState;
  const countryCode = useWatch({ control: form.control, name: 'countryCode' });
  const checkIn = useWatch({ control: form.control, name: 'checkIn' });

  // The backend refused this search: put each of its messages next to its field.
  const { setError, setValue } = form;
  useEffect(() => {
    for (const [field, messages] of Object.entries(serverErrors ?? {})) {
      if (SEARCH_FIELDS.includes(field as SearchField) && messages[0]) {
        setError(field as SearchField, { type: 'server', message: messages[0] });
      }
    }
  }, [serverErrors, setError]);

  // A URL from the home page has only cityId (A-66): find its country so the city picker can show it.
  useEffect(() => {
    if (!withStay || !initial.cityId || initial.countryCode) return;
    let active = true;
    referenceData
      .cities()
      .then((cities) => {
        const city = cities.find((c) => c.cityId === initial.cityId);
        if (active && city) setValue('countryCode', city.countryCode);
      })
      .catch(() => undefined); // the picker shows its own error and "Try again"
    return () => {
      active = false;
    };
  }, [withStay, initial.cityId, initial.countryCode, setValue]);

  const submit = form.handleSubmit((values) => router.push(hotelResultsHref(pathname, stateFromForm(values), keep)));

  return (
    <form onSubmit={submit} noValidate aria-label="Search hotels" className="space-y-4">
      {withStay && (
        <>
          <Controller
            name="countryCode"
            control={form.control}
            render={({ field }) => (
              <FormField label="Country" error={errorAt(errors, 'countryCode')} required>
                <CountryPicker
                  {...field}
                  placeholder="Choose a country"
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
                hint={countryCode ? 'Leave it empty to search the whole country.' : 'Choose a country first.'}
              >
                <CityPicker {...field} countryCode={countryCode} placeholder="Any city" disabled={!countryCode} />
              </FormField>
            )}
          />
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Check-in" error={errorAt(errors, 'checkIn')} required>
              <Input type="date" min={today} {...form.register('checkIn')} />
            </FormField>
            <FormField label="Check-out" error={errorAt(errors, 'checkOut')} required>
              <Input type="date" min={checkIn ? addDays(checkIn, 1) : today} {...form.register('checkOut')} />
            </FormField>
          </div>
        </>
      )}

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Guests" error={errorAt(errors, 'guests')}>
          <Input type="number" inputMode="numeric" min={1} step={1} {...form.register('guests', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Rooms" error={errorAt(errors, 'rooms')}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_ROOMS}
            step={1}
            {...form.register('rooms', { valueAsNumber: true })}
          />
        </FormField>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Price per night ({PLATFORM_CURRENCY})</legend>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Min" error={errorAt(errors, 'minPrice')}>
            <Input inputMode="decimal" placeholder="Any" {...form.register('minPrice')} />
          </FormField>
          <FormField label="Max" error={errorAt(errors, 'maxPrice')}>
            <Input inputMode="decimal" placeholder="Any" {...form.register('maxPrice')} />
          </FormField>
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Rating" error={errorAt(errors, 'minRating')}>
          <Select {...form.register('minRating')}>
            <option value="">Any</option>
            {MIN_RATINGS.map((r) => (
              <option key={r} value={String(r)}>
                {r}+
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label="Sort by" error={errorAt(errors, 'sort')}>
          <Select {...form.register('sort')}>
            {HOTEL_SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
        </FormField>
      </div>

      <Button type="submit" loading={isSubmitting} fullWidth>
        {withStay ? 'Search hotels' : 'Apply filters'}
      </Button>
    </form>
  );
}
