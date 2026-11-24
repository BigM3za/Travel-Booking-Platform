'use client';
// Owner: Member 1. Country, city, airport and currency pickers backed by the reference endpoints
// (GEN-12, FLT-02). Each list is loaded once per tab and cached (lib/api/reference.ts).
//
// They are native <select>s (accessible, good on phones) and take every <select> prop. The value is the
// code the backend expects: country "EG", city id, airport IATA "CAI", currency "USD".
//
// With React Hook Form, use a Controller (the options arrive after the first render):
//   <Controller name="from" control={form.control} render={({ field }) => (
//     <FormField label="From" error={errorAt(form.formState.errors, 'from')}><AirportPicker {...field} /></FormField>
//   )} />
//
// <CityPicker countryCode="EG" /> lists only that country's cities; <AirportPicker countryCode="AE" /> too.
import { useEffect, useState, type ComponentProps } from 'react';
import { errorMessage } from '@/lib/api/errors';
import { referenceData } from '@/lib/api/reference';
import type { Airport, City, Country, Currency } from '@/lib/api/types';
import { Select } from './input';

type SelectProps = Omit<ComponentProps<'select'>, 'children'>;

export interface PickerProps extends SelectProps {
  /** The empty first option, e.g. "Any country". Default: "Select…". */
  placeholder?: string;
}

interface Option {
  value: string;
  label: string;
}

type LoadState = { key: string; status: 'ready'; options: Option[] } | { key: string; status: 'error'; message: string };

function ReferenceSelect({
  loadKey,
  load,
  placeholder = 'Select…',
  disabled,
  ...props
}: PickerProps & { loadKey: string; load: () => Promise<Option[]> }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const key = `${loadKey}#${attempt}`;

  useEffect(() => {
    let active = true;
    load()
      .then((options) => active && setState({ key, status: 'ready', options }))
      .catch((error: unknown) => active && setState({ key, status: 'error', message: errorMessage(error) }));
    return () => {
      active = false;
    };
    // `load` changes identity on every render; `key` says when the list itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // A state for another list (the filter just changed) counts as still loading.
  const current = state?.key === key ? state : null;
  const options = current?.status === 'ready' ? current.options : [];
  const value = props.value;
  // Keep a chosen value visible while its list loads.
  const missing = typeof value === 'string' && value !== '' && !options.some((option) => option.value === value);

  return (
    <div className="space-y-1">
      <Select {...props} disabled={disabled || current?.status !== 'ready'} aria-busy={current ? undefined : true}>
        <option value="">{current ? placeholder : 'Loading…'}</option>
        {missing && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
      {current?.status === 'error' && (
        <p role="alert" className="text-sm text-danger">
          Couldn&apos;t load the list: {current.message}{' '}
          <button type="button" className="font-medium underline" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </p>
      )}
    </div>
  );
}

const byLabel = (a: Option, b: Option) => a.label.localeCompare(b.label);

export function CountryPicker(props: PickerProps) {
  return (
    <ReferenceSelect
      {...props}
      loadKey="countries"
      load={async () => (await referenceData.countries()).map((c: Country) => ({ value: c.code, label: c.name })).sort(byLabel)}
    />
  );
}

/** Cities, optionally only those of one country. The value is the city id (hotel search `cityId`). */
export function CityPicker({ countryCode, ...props }: PickerProps & { countryCode?: string }) {
  return (
    <ReferenceSelect
      {...props}
      loadKey={`cities:${countryCode ?? ''}`}
      load={async () => (await referenceData.cities(countryCode || undefined)).map((c: City) => ({ value: c.cityId, label: c.name })).sort(byLabel)}
    />
  );
}

/** Airports, optionally only those of one country. The value is the IATA code (flight search `from`/`to`). */
export function AirportPicker({ countryCode, ...props }: PickerProps & { countryCode?: string }) {
  return (
    <ReferenceSelect
      {...props}
      loadKey={`airports:${countryCode ?? ''}`}
      load={async () =>
        (await referenceData.airports(countryCode || undefined))
          .map((a: Airport) => ({ value: a.iataCode, label: `${a.name} (${a.iataCode})` }))
          .sort(byLabel)
      }
    />
  );
}

export function CurrencyPicker(props: PickerProps) {
  return (
    <ReferenceSelect
      {...props}
      loadKey="currencies"
      load={async () => (await referenceData.currencies()).map((c: Currency) => ({ value: c.code, label: c.code })).sort(byLabel)}
    />
  );
}
