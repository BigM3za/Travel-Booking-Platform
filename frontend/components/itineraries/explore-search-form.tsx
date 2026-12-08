'use client';
// Owner: Member 7. ITN-21: public itinerary search; filters are submitted into the URL.
import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form';
import { CityPicker, CountryPicker } from '@/components/ui/pickers';
import { Input } from '@/components/ui/input';
import type { ExploreState } from './explore-utils';

export function ExploreSearchForm({ state }: { state: ExploreState }) {
  const [country, setCountry] = useState(state.country ?? '');
  const [city, setCity] = useState(state.city ?? '');
  return (
    <form action="/explore" method="get" className="mb-6 grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-6">
      <FormField label="Keyword" className="lg:col-span-2"><Input name="q" defaultValue={state.q ?? ''} maxLength={100} placeholder="Title, country or city" /></FormField>
      <FormField label="Country"><CountryPicker name="country" value={country} onChange={(event) => { setCountry(event.target.value); setCity(''); }} placeholder="Any country" /></FormField>
      <FormField label="City"><CityPicker name="city" countryCode={country} value={city} onChange={(event) => setCity(event.target.value)} placeholder="Any city" disabled={!country} /></FormField>
      <FormField label="Minimum days"><Input name="minDays" type="number" min={1} max={60} defaultValue={state.minDays ?? ''} /></FormField>
      <FormField label="Maximum days"><Input name="maxDays" type="number" min={1} max={60} defaultValue={state.maxDays ?? ''} /></FormField>
      <div className="flex items-end gap-2 lg:col-span-6"><Button type="submit">Search itineraries</Button><Link href="/explore" className="rounded-md px-3 py-2 text-sm text-primary hover:underline">Clear filters</Link></div>
    </form>
  );
}
