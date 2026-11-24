'use client';
// Owner: Member 1. Home page flight search (GEN-15): checks the search in the browser, then opens Member 3's
// /flights results page with the backend's query names (lib/search.ts, A-66). Searching needs no login.
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { errorAt, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { AirportPicker } from '@/components/ui/pickers';
import { useToday } from '@/components/ui/use-today';
import { todayIn } from '@/lib/format/datetime';
import { CABIN_CLASSES, CABIN_LABEL, flightSearchHref, flightSearchSchema, type FlightSearchValues } from '@/lib/search';

/** The form's raw values (radio and select values are plain strings until the schema checks them). */
type FlightSearchInput = Omit<FlightSearchValues, 'tripType' | 'cabinClass'> & { tripType: string; cabinClass: string };
type FlightResolver = Resolver<FlightSearchInput, unknown, FlightSearchValues>;

// "Today" is read when the form is checked, not when the page was built.
const resolver: FlightResolver = (values, context, options) =>
  (zodResolver(flightSearchSchema(todayIn())) as unknown as FlightResolver)(values, context, options);

export function FlightSearchForm() {
  const router = useRouter();
  const today = useToday();
  const form = useForm<FlightSearchInput, unknown, FlightSearchValues>({
    resolver,
    mode: 'onTouched',
    defaultValues: {
      tripType: 'ONE_WAY',
      from: '',
      to: '',
      departureDate: '',
      returnDate: '',
      adults: 1,
      children: 0,
      infants: 0,
      cabinClass: '',
    },
  });
  const { errors, isSubmitting } = form.formState;
  const tripType = useWatch({ control: form.control, name: 'tripType' });
  const departureDate = useWatch({ control: form.control, name: 'departureDate' });

  const submit = form.handleSubmit((values) => router.push(flightSearchHref(values)));

  return (
    <form onSubmit={submit} noValidate aria-label="Search flights" className="space-y-4">
      <fieldset className="flex flex-wrap gap-x-6">
        <legend className="sr-only">Trip type</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="radio" value="ONE_WAY" {...form.register('tripType')} className="size-4 accent-primary" />
          One way
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
          <input type="radio" value="ROUND_TRIP" {...form.register('tripType')} className="size-4 accent-primary" />
          Round trip
        </label>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name="from"
          control={form.control}
          render={({ field }) => (
            <FormField label="From" error={errorAt(errors, 'from')} required>
              <AirportPicker {...field} placeholder="Departure airport" />
            </FormField>
          )}
        />
        <Controller
          name="to"
          control={form.control}
          render={({ field }) => (
            <FormField label="To" error={errorAt(errors, 'to')} required>
              <AirportPicker {...field} placeholder="Arrival airport" />
            </FormField>
          )}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Departure date" error={errorAt(errors, 'departureDate')} hint="The local date at the departure airport." required>
          <Input type="date" min={today} {...form.register('departureDate')} />
        </FormField>
        {tripType === 'ROUND_TRIP' && (
          <FormField label="Return date" error={errorAt(errors, 'returnDate')} required>
            <Input type="date" min={departureDate || today} {...form.register('returnDate')} />
          </FormField>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4 lg:grid-cols-4">
        <FormField label="Adults" error={errorAt(errors, 'adults')} hint="12+">
          <Input type="number" inputMode="numeric" min={1} step={1} {...form.register('adults', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Children" error={errorAt(errors, 'children')} hint="2 to 11">
          <Input type="number" inputMode="numeric" min={0} step={1} {...form.register('children', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Infants" error={errorAt(errors, 'infants')} hint="Under 2">
          <Input type="number" inputMode="numeric" min={0} step={1} {...form.register('infants', { valueAsNumber: true })} />
        </FormField>
        <FormField label="Cabin" error={errorAt(errors, 'cabinClass')} className="col-span-3 lg:col-span-1">
          <Select {...form.register('cabinClass')}>
            <option value="">Any cabin</option>
            {CABIN_CLASSES.map((cabin) => (
              <option key={cabin} value={cabin}>
                {CABIN_LABEL[cabin]}
              </option>
            ))}
          </Select>
        </FormField>
      </div>

      <Button type="submit" loading={isSubmitting} className="w-full sm:w-auto">
        Search flights
      </Button>
    </form>
  );
}
