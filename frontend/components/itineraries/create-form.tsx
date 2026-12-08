'use client';
// Owner: Member 7. ITN-01: create a private itinerary; day count, dates and visibility are backend-owned.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { FormError, FormField, SubmitButton, useApiForm, errorAt } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { CountryPicker } from '@/components/ui/pickers';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { useToday } from '@/components/ui/use-today';
import type { Itinerary } from './types';

const schema = z.object({
  title: z.string().trim().min(1, 'Enter a title').max(100, 'Use at most 100 characters'),
  countries: z.array(z.string()).min(1, 'Choose at least one country'),
  startDate: z.string().min(1, 'Choose the first day of your trip'),
});

export function ItineraryCreateForm() {
  const router = useRouter();
  const toast = useToast();
  const today = useToday();
  const [countryToAdd, setCountryToAdd] = useState('');
  const form = useApiForm({
    schema,
    defaultValues: { title: '', countries: [] as string[], startDate: '' },
    onSubmit: async (values) => {
      const itinerary = await apiClient.post<Itinerary>('/itineraries', { body: values });
      toast.success('Itinerary created');
      router.replace(`/itineraries/${itinerary.id}`);
      router.refresh();
    },
  });
  const selected = form.watch('countries');

  function addCountry() {
    if (countryToAdd && !selected.includes(countryToAdd)) {
      form.setValue('countries', [...selected, countryToAdd], { shouldDirty: true, shouldValidate: true });
    }
    setCountryToAdd('');
  }

  return (
    <form onSubmit={form.submit} noValidate className="space-y-5">
      <FormError form={form} />
      <FormField label="Itinerary title" error={errorAt(form.formState.errors, 'title')} required>
        <Input {...form.register('title')} maxLength={100} autoComplete="off" placeholder="A week in Egypt" />
      </FormField>
      <FormField label="Countries" hint="Choose one or more countries." error={errorAt(form.formState.errors, 'countries')} required>
        <CountryPicker value={countryToAdd} onChange={(event) => setCountryToAdd(event.target.value)} className="w-full" />
      </FormField>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant="secondary" onClick={addCountry} disabled={!countryToAdd || selected.includes(countryToAdd)}>Add country</Button>
      </div>
      {selected.length > 0 && (
          <ul aria-label="Selected countries" className="mt-2 flex flex-wrap gap-2">
            {selected.map((code) => (
              <li key={code} className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-sm">
                <span>{code}</span>
                <button type="button" className="font-semibold text-muted hover:text-danger" aria-label={`Remove ${code}`} onClick={() => form.setValue('countries', selected.filter((item) => item !== code), { shouldDirty: true, shouldValidate: true })}>×</button>
              </li>
            ))}
          </ul>
      )}
      <FormField label="First day" hint="Day numbers and later dates are calculated from this date." error={errorAt(form.formState.errors, 'startDate')} required>
        <Input type="date" min={today} {...form.register('startDate')} />
      </FormField>
      <p className="text-sm text-muted">New itineraries are private. You can share one from its editor.</p>
      <SubmitButton form={form}>Create itinerary</SubmitButton>
    </form>
  );
}
