'use client';
// Owner: Member 3. The flight search card (FLT-11, FLT-12, FLT-15): airports, one way or round trip, dates,
// passengers, cabin, price filter and sort. It checks what the backend checks, then opens the results URL: the
// search state lives in the URL, so the results page is server-rendered and shareable.
//
// Embeddable (ITN-26, Member 7). Same props as Member 5's HotelSearchForm:
//   <FlightSearchForm initial={readFlightSearch(params)} />                                  // /flights
//   <FlightSearchForm initial={state} variant="filters" pathname={`/itineraries/${id}/edit`} keep={{ group: '2' }} />
// The "filters" variant leaves out airports, trip type and dates (the host page supplies them) and keeps passengers,
// cabin, price filter and sort.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { errorAt, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { AirportPicker } from '@/components/ui/pickers';
import { useToday } from '@/components/ui/use-today';
import { todayIn } from '@/lib/format/datetime';
import { CABIN_CLASSES, cabinLabel } from './flight-utils';
import {
  FLIGHT_SORTS,
  SEARCH_FIELDS,
  flightResultsHref,
  flightSearchFormSchema,
  formValuesFrom,
  stateFromForm,
  type FlightSearchFormValues,
  type FlightSearchState,
  type SearchField,
} from './search-params';

type FormResolver = Resolver<FlightSearchFormValues>;

export interface FlightSearchFormProps {
  /** The current search, usually readFlightSearch(searchParams). */
  initial: FlightSearchState;
  /** Where the results are shown. Default: /flights. */
  pathname?: string;
  /** Extra URL parameters to keep, e.g. Member 7's { group: '2' }. */
  keep?: Record<string, string>;
  /** "full" (default) or "filters": no airports, trip type or dates. */
  variant?: 'full' | 'filters';
  /** The backend's field errors for this search (ApiError.fieldErrors), shown next to the fields (GEN-02). */
  serverErrors?: Record<string, string[]>;
}

export function FlightSearchForm({ initial, pathname = '/flights', keep, variant = 'full', serverErrors }: FlightSearchFormProps) {
  const router = useRouter();
  const today = useToday();
  const withRoute = variant === 'full';
  // "Today" is read when the form is checked, not when the page was rendered.
  const resolver: FormResolver = (values, context, options) =>
    (zodResolver(flightSearchFormSchema(todayIn(), withRoute)) as unknown as FormResolver)(values, context, options);

  const form = useForm<FlightSearchFormValues>({ resolver, mode: 'onTouched', defaultValues: formValuesFrom(initial) });
  const { errors, isSubmitting } = form.formState;
  const tripType = useWatch({ control: form.control, name: 'tripType' });
  const departureDate = useWatch({ control: form.control, name: 'departureDate' });

  // The backend refused this search: put each of its messages next to its field.
  const { setError } = form;
  useEffect(() => {
    for (const [field, messages] of Object.entries(serverErrors ?? {})) {
      if (SEARCH_FIELDS.includes(field as SearchField) && messages[0]) {
        setError(field as SearchField, { type: 'server', message: messages[0] });
      }
    }
  }, [serverErrors, setError]);

  const submit = form.handleSubmit((values) => router.push(flightResultsHref(pathname, stateFromForm(values), keep)));

  return (
    <form onSubmit={submit} noValidate aria-label="Search flights" className="space-y-4">
      {withRoute && (
        <>
          <FormField label="Trip type" error={errorAt(errors, 'tripType')}>
            <Select {...form.register('tripType')}>
              <option value="ONE_WAY">One way</option>
              <option value="ROUND_TRIP">Round trip</option>
            </Select>
          </FormField>
          <Controller
            name="from"
            control={form.control}
            render={({ field }) => (
              <FormField label="From" error={errorAt(errors, 'from')} required>
                <AirportPicker {...field} placeholder="Choose an airport" />
              </FormField>
            )}
          />
          <Controller
            name="to"
            control={form.control}
            render={({ field }) => (
              <FormField label="To" error={errorAt(errors, 'to')} required>
                <AirportPicker {...field} placeholder="Choose an airport" />
              </FormField>
            )}
          />
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Departure" error={errorAt(errors, 'departureDate')} required>
              <Input type="date" min={today} {...form.register('departureDate')} />
            </FormField>
            {tripType === 'ROUND_TRIP' && (
              <FormField label="Return" error={errorAt(errors, 'returnDate')} required>
                <Input type="date" min={departureDate || today} {...form.register('returnDate')} />
              </FormField>
            )}
          </div>
        </>
      )}

      <div className="grid grid-cols-3 gap-3">
        <FormField label="Adults" error={errorAt(errors, 'adults')} hint="12+">
          <Input type="number" inputMode="numeric" min={1} step={1} {...form.register('adults', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Children" error={errorAt(errors, 'children')} hint="2-11">
          <Input type="number" inputMode="numeric" min={0} step={1} {...form.register('children', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Infants" error={errorAt(errors, 'infants')} hint="Under 2">
          <Input type="number" inputMode="numeric" min={0} step={1} {...form.register('infants', { valueAsNumber: true })} />
        </FormField>
      </div>

      <FormField label="Cabin" error={errorAt(errors, 'cabinClass')}>
        <Select {...form.register('cabinClass')}>
          <option value="">Any cabin</option>
          {CABIN_CLASSES.map((c) => (
            <option key={c} value={c}>
              {cabinLabel(c)}
            </option>
          ))}
        </Select>
      </FormField>

      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Total price for everyone ({PLATFORM_CURRENCY})</legend>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Min" error={errorAt(errors, 'minPrice')}>
            <Input inputMode="decimal" placeholder="Any" {...form.register('minPrice')} />
          </FormField>
          <FormField label="Max" error={errorAt(errors, 'maxPrice')}>
            <Input inputMode="decimal" placeholder="Any" {...form.register('maxPrice')} />
          </FormField>
        </div>
      </fieldset>

      <FormField label="Sort by" error={errorAt(errors, 'sort')}>
        <Select {...form.register('sort')}>
          {FLIGHT_SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </FormField>

      <Button type="submit" loading={isSubmitting} fullWidth>
        {withRoute ? 'Search flights' : 'Apply filters'}
      </Button>
    </form>
  );
}
