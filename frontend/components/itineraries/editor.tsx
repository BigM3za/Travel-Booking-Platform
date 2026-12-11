'use client';
// Owner: Member 7. ITN-01/05/07/08/10/12/14/16/18/20 editor and budget summary.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Controller } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { DateOnly, Money } from '@/components/ui/format';
import { errorAt, FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { CityPicker, CountryPicker, CurrencyPicker } from '@/components/ui/pickers';
import { EmptyState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { referenceData } from '@/lib/api/reference';
import { ImageUpload } from '@/components/ui/image-upload';
import { Input, Select, Textarea } from '@/components/ui/input';
import type { BudgetCategory, Itinerary, ItineraryActivity, ItineraryBudgetEntry, ItineraryBudgetSummary, ItineraryDay, ItineraryTransportCost, Visibility } from './types';
import { cityLabel, cityNameMap, type CityNames } from './city-names';
import { activitySchema } from './activity-form';
import { revalidateItineraryPages } from './revalidate';

type MutationMethod = 'post' | 'patch' | 'delete';
const subscribeToHydration = () => () => {};
const clientIsHydrated = () => true;
const serverIsHydrated = () => false;
const categories: { value: BudgetCategory; label: string }[] = [
  { value: 'FOOD', label: 'Food' },
  { value: 'ACCOMMODATION', label: 'Accommodation' },
  { value: 'IN_CITY_TRANSPORT', label: 'In-city transport' },
  { value: 'ACTIVITIES', label: 'Activities' },
];

export function ItineraryEditor({ initial, initialSummary, initialCityNames }: { initial: Itinerary; initialSummary: ItineraryBudgetSummary; initialCityNames: CityNames }) {
  const router = useRouter();
  const toast = useToast();
  const [itinerary, setItinerary] = useState(initial);
  const [summary, setSummary] = useState(initialSummary);
  const [summaryError, setSummaryError] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [cityNames, setCityNames] = useState(initialCityNames);
  const [cityNamesError, setCityNamesError] = useState('');

  async function refreshMissingCityNames(next: Itinerary) {
    const cityIds = [...new Set([
      ...next.days.map((day) => day.cityId),
      ...next.cityGroups.map((group) => group.cityId),
      ...next.transportCosts.flatMap((cost) => [cost.fromCityId, cost.toCityId]),
    ])];
    const missing = cityIds.filter((cityId) => !cityNames[cityId]);
    if (missing.length === 0) return;
    try {
      const cities = (await Promise.all([...new Set(next.countries)].map((country) => referenceData.cities(country)))).flat();
      const resolved = cityNameMap(cities, missing);
      setCityNames((current) => ({ ...current, ...resolved }));
      const unresolved = missing.filter((cityId) => !resolved[cityId]);
      setCityNamesError(unresolved.length ? `Could not resolve city names for ${unresolved.join(', ')}.` : '');
    } catch (error) {
      setCityNamesError(`City names could not be refreshed: ${errorMessage(error)}`);
    }
  }

  async function refreshSummary(currency = summary.currency) {
    setSummaryLoading(true);
    setSummaryError('');
    try {
      const next = await apiClient.get<ItineraryBudgetSummary>(`/itineraries/${itinerary.id}/budget-summary`, { query: { currency } });
      setSummary(next);
    } catch (error) {
      setSummaryError(errorMessage(error));
    } finally {
      setSummaryLoading(false);
    }
  }

  async function mutate(method: MutationMethod, path: string, body?: unknown): Promise<Itinerary> {
    const options = body === undefined ? undefined : { body };
    let next: Itinerary;
    if (method === 'post') next = await apiClient.post<Itinerary>(path, options);
    else if (method === 'patch') next = await apiClient.patch<Itinerary>(path, options);
    else next = await apiClient.delete<Itinerary>(path);
    setItinerary(next);
    void refreshMissingCityNames(next);
    void refreshSummary(summary.currency);
    // The travel searches are server-rendered siblings; refresh when their dates or cities changed.
    if (next.startDate !== itinerary.startDate || next.days.length !== itinerary.days.length ||
      next.days.some((day, index) => day.cityId !== itinerary.days[index]?.cityId)) router.refresh();
    return next;
  }

  async function refreshPublicPages(id: string, ownerId: string, outcome: 'saved' | 'deleted') {
    const refreshed = await revalidateItineraryPages(id, ownerId).catch(() => false);
    if (!refreshed) toast.info(`Itinerary ${outcome}, but its public pages could not be refreshed. They update within a minute.`);
  }

  async function removeItinerary() {
    await apiClient.delete(`/itineraries/${itinerary.id}`);
    await refreshPublicPages(itinerary.id, itinerary.ownerId, 'deleted');
    router.replace('/itineraries');
    router.refresh();
  }

  const updateItinerary = async (body: Partial<Pick<Itinerary, 'title' | 'countries' | 'startDate' | 'visibility'>>) => {
    const updated = await mutate('patch', `/itineraries/${itinerary.id}`, body);
    if (itinerary.visibility === 'PUBLIC' || updated.visibility === 'PUBLIC') {
      await refreshPublicPages(updated.id, updated.ownerId, 'saved');
    }
    return updated;
  };

  return (
    <div className="space-y-8">
      {cityNamesError && <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 p-3 text-sm text-danger">{cityNamesError}</p>}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Trip details</CardTitle>
            <p className="mt-1 text-sm text-muted">Changes to the first date recalculate every day date on the backend.</p>
          </div>
          <ConfirmButton
            title="Delete this itinerary?"
            description="This permanently deletes this plan and its activity images. Other travellers’ clones remain independent."
            confirmLabel="Delete itinerary"
            successMessage="Itinerary deleted"
            onConfirm={removeItinerary}
          >Delete itinerary</ConfirmButton>
        </div>
        <ItineraryDetailsForm itinerary={itinerary} onSave={updateItinerary} />
      </Card>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Budget summary</CardTitle>
            <p className="mt-1 text-sm text-muted">Amounts are converted using the latest available daily exchange rate.</p>
          </div>
          <FormField label="Display currency">
            <CurrencyPicker value={summary.currency} onChange={(event) => void refreshSummary(event.target.value)} disabled={summaryLoading} />
          </FormField>
        </div>
        {summaryError && <p role="alert" className="mt-3 text-sm text-danger">{summaryError}</p>}
        {summary.stale && <p role="status" className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">Exchange rates are temporarily unavailable. These totals use the latest cached rates{summary.rateDate ? ` from ${summary.rateDate}` : ''}.</p>}
        {summary.rateDate && <p className="mt-2 text-xs text-muted">Rate date: {summary.rateDate}</p>}
        <p className="mt-4 text-2xl font-semibold"><Money amount={summary.total} currency={summary.currency} /></p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(summary.categories).map(([category, total]) => (
            <div key={category} className="rounded-md bg-surface p-3">
              <dt className="text-sm text-muted">{category.replaceAll('_', ' ').toLowerCase()}</dt>
              <dd className="mt-1 font-medium"><Money amount={total} currency={summary.currency} /></dd>
            </div>
          ))}
        </dl>
        {summary.days.length > 0 && (
          <div className="mt-5">
            <h3 className="font-semibold">By day</h3>
            <ul className="mt-2 divide-y divide-border">
              {summary.days.map((day) => <li key={`${day.dayNumber}-${day.date}`} className="flex justify-between gap-3 py-2 text-sm"><span>Day {day.dayNumber} · <DateOnly value={day.date} /></span><Money amount={day.total} currency={summary.currency} /></li>)}
            </ul>
          </div>
        )}
        {summary.cityGroups.length > 0 && (
          <div className="mt-5">
            <h3 className="font-semibold">By city group</h3>
            <ul className="mt-2 divide-y divide-border">
              {summary.cityGroups.map((group) => <li key={`${group.cityId}-${group.firstDay}`} className="flex justify-between gap-3 py-2 text-sm"><span>{cityLabel(cityNames, group.cityId)} · Days {group.firstDay}–{group.lastDay}</span><Money amount={group.subtotal} currency={summary.currency} /></li>)}
            </ul>
          </div>
        )}
      </Card>

      <section aria-labelledby="days-heading" className="space-y-4">
        <div>
          <h2 id="days-heading" className="text-xl font-semibold">Days and activities</h2>
          <p className="mt-1 text-sm text-muted">Day numbers, dates, and city groups are calculated from the itinerary order. Add or move days; the backend recalculates them.</p>
        </div>
        {itinerary.days.length === 0 ? <EmptyState title="No days yet" description="Add a city to create the first day of your itinerary." /> : (
          <ol className="space-y-4">
            {itinerary.days.map((day) => (
              <li key={day.id} id={`day-${day.id}`}>
                <DayEditor
                  itineraryId={itinerary.id}
                  day={day}
                  dayCount={itinerary.days.length}
                  cityNames={cityNames}
                  onMutate={mutate}
                  onItineraryChange={setItinerary}
                />
              </li>
            ))}
          </ol>
        )}
        <AddDayForm onAdd={(body) => mutate('post', `/itineraries/${itinerary.id}/days`, body)} />
      </section>

      <TransportCostsEditor itinerary={itinerary} cityNames={cityNames} onMutate={mutate} />
    </div>
  );
}

function ItineraryDetailsForm({ itinerary, onSave }: {
  itinerary: Itinerary;
  onSave: (body: Partial<Pick<Itinerary, 'title' | 'countries' | 'startDate' | 'visibility'>>) => Promise<Itinerary>;
}) {
  // Do not accept input until React Hook Form can capture it in the streamed editor.
  const hydrated = useSyncExternalStore(subscribeToHydration, clientIsHydrated, serverIsHydrated);
  const [countryToAdd, setCountryToAdd] = useState('');
  const schema = z.object({ title: z.string().trim().min(1, 'Enter a title').max(100), countries: z.array(z.string()).min(1, 'Choose at least one country'), startDate: z.string().min(1, 'Choose a start date'), visibility: z.enum(['PRIVATE', 'PUBLIC']) });
  const form = useApiForm({ schema, defaultValues: { title: itinerary.title, countries: itinerary.countries, startDate: itinerary.startDate, visibility: itinerary.visibility as Visibility }, onSubmit: onSave });
  const countries = form.watch('countries');
  return (
    <form onSubmit={form.submit} noValidate className="mt-5">
      <FormError form={form} />
      <fieldset disabled={!hydrated} className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Title" error={errorAt(form.formState.errors, 'title')} required><Input {...form.register('title')} maxLength={100} /></FormField>
          <FormField label="First day" error={errorAt(form.formState.errors, 'startDate')} required><Input type="date" {...form.register('startDate')} /></FormField>
        </div>
        <FormField label="Countries" error={errorAt(form.formState.errors, 'countries')} required>
          <CountryPicker value={countryToAdd} onChange={(event) => setCountryToAdd(event.target.value)} className="w-full" />
        </FormField>
        <div className="flex gap-2"><Button type="button" variant="secondary" onClick={() => { if (countryToAdd && !countries.includes(countryToAdd)) form.setValue('countries', [...countries, countryToAdd], { shouldDirty: true }); setCountryToAdd(''); }} disabled={!countryToAdd || countries.includes(countryToAdd)}>Add country</Button></div>
        <ul className="mt-2 flex flex-wrap gap-2">{countries.map((code) => <li key={code} className="flex items-center gap-2 rounded-full border border-border px-3 py-1 text-sm">{code}<button type="button" aria-label={`Remove ${code}`} onClick={() => form.setValue('countries', countries.filter((item) => item !== code), { shouldDirty: true })}>×</button></li>)}</ul>
        <FormField label="Sharing" hint="Public plans are visible in Explore. You can switch back to private at any time.">
          <Select {...form.register('visibility')}><option value="PRIVATE">Private</option><option value="PUBLIC">Public</option></Select>
        </FormField>
        <SubmitButton form={form}>Save trip details</SubmitButton>
      </fieldset>
    </form>
  );
}

function AddDayForm({ onAdd }: { onAdd: (body: { cityId: string; notes?: string }) => Promise<Itinerary> }) {
  const schema = z.object({ cityId: z.string().min(1, 'Choose a city'), notes: z.string().max(2000, 'Use at most 2000 characters') });
  const form = useApiForm({ schema, defaultValues: { cityId: '', notes: '' }, onSubmit: async (values) => { await onAdd(values); form.reset({ cityId: '', notes: '' }); } });
  return (
    <Card>
      <CardTitle>Add a day</CardTitle>
      <form onSubmit={form.submit} noValidate className="mt-4 space-y-3">
        <FormError form={form} />
        <Controller name="cityId" control={form.control} render={({ field }) => <FormField label="City" error={errorAt(form.formState.errors, 'cityId')} required><CityPicker {...field} placeholder="Choose a city" /></FormField>} />
        <FormField label="Notes" error={errorAt(form.formState.errors, 'notes')}><Textarea {...form.register('notes')} rows={2} maxLength={2000} placeholder="Anything to remember for this day?" /></FormField>
        <SubmitButton form={form}>Add day</SubmitButton>
      </form>
    </Card>
  );
}

function DayEditor({ itineraryId, day, dayCount, cityNames, onMutate, onItineraryChange }: { itineraryId: string; day: ItineraryDay; dayCount: number; cityNames: CityNames; onMutate: (method: MutationMethod, path: string, body?: unknown) => Promise<Itinerary>; onItineraryChange: (itinerary: Itinerary) => void }) {
  const schema = z.object({ cityId: z.string().min(1, 'Choose a city'), notes: z.string().max(2000) });
  const form = useApiForm({ schema, defaultValues: { cityId: day.cityId, notes: day.notes }, onSubmit: (values) => onMutate('patch', `/itineraries/${itineraryId}/days/${day.id}`, values) });
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><CardTitle>Day {day.dayNumber} · {cityLabel(cityNames, day.cityId)}</CardTitle><p className="mt-1 text-sm text-muted"><DateOnly value={day.date} /></p></div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={day.dayNumber <= 1} aria-label={`Move day ${day.dayNumber} earlier`} onClick={() => void onMutate('patch', `/itineraries/${itineraryId}/days/reorder`, { dayId: day.id, position: day.dayNumber - 1 })}>Move up</Button>
          <Button type="button" size="sm" variant="secondary" disabled={day.dayNumber >= dayCount} aria-label={`Move day ${day.dayNumber} later`} onClick={() => void onMutate('patch', `/itineraries/${itineraryId}/days/reorder`, { dayId: day.id, position: day.dayNumber + 1 })}>Move down</Button>
          <ConfirmButton title={`Delete day ${day.dayNumber}?`} description="Its activities, budget entries, and transport costs assigned to this day will also be removed." confirmLabel="Delete day" onConfirm={() => onMutate('delete', `/itineraries/${itineraryId}/days/${day.id}`)}>Delete day</ConfirmButton>
        </div>
      </div>
      <form onSubmit={form.submit} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
        <FormError form={form} />
        <Controller name="cityId" control={form.control} render={({ field }) => <FormField label="City" error={errorAt(form.formState.errors, 'cityId')} required><CityPicker {...field} placeholder="Choose a city" /></FormField>} />
        <FormField label="Notes" error={errorAt(form.formState.errors, 'notes')}><Textarea {...form.register('notes')} rows={2} maxLength={2000} /></FormField>
        <SubmitButton form={form}>Save day</SubmitButton>
      </form>
      <div className="mt-6 grid gap-5 border-t border-border pt-5 lg:grid-cols-2">
        <section aria-label={`Activities for day ${day.dayNumber}`}>
          <h3 className="font-semibold">Activities</h3>
          {day.activities.length ? <ul className="mt-3 space-y-3">{day.activities.map((activity) => <li key={activity.id}><ActivityEditor activity={activity} onMutate={onMutate} onItineraryChange={onItineraryChange} /></li>)}</ul> : <p className="mt-2 text-sm text-muted">No activities added.</p>}
          <AddActivityForm onAdd={(body) => onMutate('post', `/itineraries/${itineraryId}/days/${day.id}/activities`, body)} />
        </section>
        <section aria-label={`Budget for day ${day.dayNumber}`}>
          <h3 className="font-semibold">Budget entries</h3>
          {day.budgets.length ? <ul className="mt-3 space-y-3">{day.budgets.map((entry) => <li key={entry.id}><BudgetEntryEditor entry={entry} onMutate={onMutate} /></li>)}</ul> : <p className="mt-2 text-sm text-muted">No budget entries added.</p>}
          <AddBudgetForm onAdd={(body) => onMutate('post', `/itineraries/${itineraryId}/days/${day.id}/budgets`, body)} />
        </section>
      </div>
    </Card>
  );
}

function ActivityEditor({ activity, onMutate, onItineraryChange }: { activity: ItineraryActivity; onMutate: (method: MutationMethod, path: string, body?: unknown) => Promise<Itinerary>; onItineraryChange: (itinerary: Itinerary) => void }) {
  const form = useApiForm({ schema: activitySchema, defaultValues: { name: activity.name, description: activity.description, time: activity.time ?? '', amount: activity.cost ? String(activity.cost.amount) : '', currency: activity.cost?.currency ?? PLATFORM_CURRENCY }, onSubmit: (values) => onMutate('patch', `/activities/${activity.id}`, values) });
  return (
    <div className="rounded-md border border-border p-3">
      <form onSubmit={form.submit} noValidate className="space-y-3">
        <FormError form={form} />
        <FormField label="Activity name" error={errorAt(form.formState.errors, 'name')} required><Input {...form.register('name')} maxLength={150} /></FormField>
        <FormField label="Description" error={errorAt(form.formState.errors, 'description')}><Textarea {...form.register('description')} rows={2} maxLength={2000} /></FormField>
        <div className="grid gap-3 sm:grid-cols-3">
          <Controller name="time" control={form.control} render={({ field }) => <FormField label="Time" error={errorAt(form.formState.errors, 'time')} hint="24-hour clock"><Input type="time" {...field} onChange={(event) => field.onChange(event.currentTarget.value)} value={field.value ?? ''} /></FormField>} />
          <FormField label="Cost" error={errorAt(form.formState.errors, 'amount')}><Input type="number" min={0} step="0.01" {...form.register('amount')} /></FormField>
          <Controller name="currency" control={form.control} render={({ field }) => <FormField label="Currency"><CurrencyPicker {...field} /></FormField>} />
        </div>
        <div className="flex flex-wrap items-center gap-3"><SubmitButton form={form}>Save activity</SubmitButton><ConfirmButton title="Delete this activity?" description="The activity and its uploaded images will be removed." confirmLabel="Delete activity" onConfirm={() => onMutate('delete', `/activities/${activity.id}`)}>Delete activity</ConfirmButton></div>
      </form>
      <ul className="mt-3 flex flex-wrap gap-2">{activity.images.map((image) => <li key={image.id} className="flex items-center gap-2 rounded border border-border p-2 text-sm"><a href={image.url} target="_blank" rel="noreferrer" className="underline">{image.originalName}</a><ConfirmButton title="Remove this image?" confirmLabel="Remove image" onConfirm={() => onMutate('delete', `/activities/${activity.id}/images/${image.id}`)}>Remove</ConfirmButton></li>)}</ul>
      <ImageUpload<Itinerary> endpoint={`/activities/${activity.id}/images`} label="Add activity image" hint="Up to 5 images per activity." onUploaded={onItineraryChange} />
    </div>
  );
}

function AddActivityForm({ onAdd }: { onAdd: (body: unknown) => Promise<Itinerary> }) {
  const form = useApiForm({ schema: activitySchema, defaultValues: { name: '', description: '', time: '', amount: '', currency: PLATFORM_CURRENCY }, onSubmit: async (values) => { await onAdd(values); form.reset({ name: '', description: '', time: '', amount: '', currency: PLATFORM_CURRENCY }); } });
  return <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-primary">Add activity</summary><form onSubmit={form.submit} noValidate className="mt-3 space-y-3"><FormError form={form} /><FormField label="Activity name" error={errorAt(form.formState.errors, 'name')} required><Input {...form.register('name')} maxLength={150} /></FormField><FormField label="Description" error={errorAt(form.formState.errors, 'description')}><Textarea {...form.register('description')} rows={2} maxLength={2000} /></FormField><div className="grid grid-cols-3 gap-2"><FormField label="Time" error={errorAt(form.formState.errors, 'time')}><Input type="time" {...form.register('time')} /></FormField><FormField label="Cost" error={errorAt(form.formState.errors, 'amount')}><Input type="number" min={0} step="0.01" {...form.register('amount')} /></FormField><Controller name="currency" control={form.control} render={({ field }) => <FormField label="Currency"><CurrencyPicker {...field} /></FormField>} /></div><SubmitButton form={form}>Add activity</SubmitButton></form></details>;
}

const budgetSchema = z.object({ category: z.enum(['FOOD', 'ACCOMMODATION', 'IN_CITY_TRANSPORT', 'ACTIVITIES']), amount: z.coerce.number().finite().min(0, 'Enter 0 or more'), currency: z.string().min(1, 'Choose a currency'), description: z.string().max(200) });

function AddBudgetForm({ onAdd }: { onAdd: (body: z.output<typeof budgetSchema>) => Promise<Itinerary> }) {
  const form = useApiForm({ schema: budgetSchema, defaultValues: { category: 'FOOD' as BudgetCategory, amount: 0, currency: PLATFORM_CURRENCY, description: '' }, onSubmit: async (values) => { await onAdd(values); form.reset({ category: 'FOOD', amount: 0, currency: PLATFORM_CURRENCY, description: '' }); } });
  return <details className="mt-3"><summary className="cursor-pointer text-sm font-medium text-primary">Add budget entry</summary><form onSubmit={form.submit} noValidate className="mt-3 space-y-3"><FormError form={form} /><div className="grid grid-cols-2 gap-2"><FormField label="Category" error={errorAt(form.formState.errors, 'category')}><Select {...form.register('category')}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></FormField><FormField label="Amount" error={errorAt(form.formState.errors, 'amount')}><Input type="number" min={0} step="0.01" {...form.register('amount', { valueAsNumber: true })} /></FormField></div><div className="grid grid-cols-2 gap-2"><Controller name="currency" control={form.control} render={({ field }) => <FormField label="Currency" error={errorAt(form.formState.errors, 'currency')}><CurrencyPicker {...field} /></FormField>} /><FormField label="Note" error={errorAt(form.formState.errors, 'description')}><Input {...form.register('description')} maxLength={200} /></FormField></div><SubmitButton form={form}>Add budget entry</SubmitButton></form></details>;
}

function BudgetEntryEditor({ entry, onMutate }: { entry: ItineraryBudgetEntry; onMutate: (method: MutationMethod, path: string, body?: unknown) => Promise<Itinerary> }) {
  const form = useApiForm({ schema: budgetSchema, defaultValues: { category: entry.category, amount: entry.amount, currency: entry.currency, description: entry.description }, onSubmit: (values) => onMutate('patch', `/budgets/${entry.id}`, values) });
  return <form onSubmit={form.submit} noValidate className="rounded-md border border-border p-3"><FormError form={form} /><div className="grid grid-cols-2 gap-2"><FormField label="Category" error={errorAt(form.formState.errors, 'category')}><Select {...form.register('category')}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></FormField><FormField label="Amount" error={errorAt(form.formState.errors, 'amount')}><Input type="number" min={0} step="0.01" {...form.register('amount', { valueAsNumber: true })} /></FormField></div><div className="mt-2 grid grid-cols-2 gap-2"><Controller name="currency" control={form.control} render={({ field }) => <FormField label="Currency"><CurrencyPicker {...field} /></FormField>} /><FormField label="Note"><Input {...form.register('description')} maxLength={200} /></FormField></div><div className="mt-3 flex gap-2"><SubmitButton form={form}>Save entry</SubmitButton><ConfirmButton title="Delete this budget entry?" confirmLabel="Delete entry" onConfirm={() => onMutate('delete', `/budgets/${entry.id}`)}>Delete</ConfirmButton></div></form>;
}

const transportSchema = z.object({ mode: z.string().trim().min(1, 'Enter a transport mode').max(50), fromCityId: z.string().min(1, 'Choose the origin city'), toCityId: z.string().min(1, 'Choose the destination city'), amount: z.coerce.number().finite().min(0, 'Enter 0 or more'), currency: z.string().min(1), dayId: z.string().min(1, 'Choose the itinerary day') });

function TransportCostsEditor({ itinerary, cityNames, onMutate }: { itinerary: Itinerary; cityNames: CityNames; onMutate: (method: MutationMethod, path: string, body?: unknown) => Promise<Itinerary> }) {
  const form = useApiForm({ schema: transportSchema, defaultValues: { mode: 'Train', fromCityId: '', toCityId: '', amount: 0, currency: PLATFORM_CURRENCY, dayId: itinerary.days[0]?.id ?? '' }, onSubmit: async (values) => { await onMutate('post', `/itineraries/${itinerary.id}/transport-costs`, values); form.reset({ mode: 'Train', fromCityId: '', toCityId: '', amount: 0, currency: PLATFORM_CURRENCY, dayId: itinerary.days[0]?.id ?? '' }); } });
  return (
    <Card>
      <CardTitle>Between-city transport</CardTitle>
      {itinerary.transportCosts.length ? <ul className="mt-4 space-y-3">{itinerary.transportCosts.map((cost) => <TransportCostRow key={cost.id} cost={cost} days={itinerary.days} cityNames={cityNames} onMutate={onMutate} />)}</ul> : <p className="mt-2 text-sm text-muted">No intercity transport costs added.</p>}
      {itinerary.days.length === 0 ? <p className="mt-4 text-sm text-muted">Add a day before adding transport costs.</p> : (
        <form onSubmit={form.submit} noValidate className="mt-5 space-y-3 border-t border-border pt-4"><h3 className="font-medium">Add transport cost</h3><FormError form={form} /><div className="grid gap-3 sm:grid-cols-3"><FormField label="Mode" error={errorAt(form.formState.errors, 'mode')} required><Input {...form.register('mode')} maxLength={50} /></FormField><Controller name="fromCityId" control={form.control} render={({ field }) => <FormField label="From city" error={errorAt(form.formState.errors, 'fromCityId')} required><CityPicker {...field} /></FormField>} /><Controller name="toCityId" control={form.control} render={({ field }) => <FormField label="To city" error={errorAt(form.formState.errors, 'toCityId')} required><CityPicker {...field} /></FormField>} /></div><div className="grid gap-3 sm:grid-cols-3"><FormField label="Amount" error={errorAt(form.formState.errors, 'amount')} required><Input type="number" min={0} step="0.01" {...form.register('amount', { valueAsNumber: true })} /></FormField><Controller name="currency" control={form.control} render={({ field }) => <FormField label="Currency" error={errorAt(form.formState.errors, 'currency')}><CurrencyPicker {...field} /></FormField>} /><FormField label="Assign to day" error={errorAt(form.formState.errors, 'dayId')}><Select {...form.register('dayId')}>{itinerary.days.map((day) => <option key={day.id} value={day.id}>Day {day.dayNumber} · {cityLabel(cityNames, day.cityId)}</option>)}</Select></FormField></div><SubmitButton form={form}>Add transport cost</SubmitButton></form>
      )}
    </Card>
  );
}

function TransportCostRow({ cost, days, cityNames, onMutate }: { cost: ItineraryTransportCost; days: ItineraryDay[]; cityNames: CityNames; onMutate: (method: MutationMethod, path: string, body?: unknown) => Promise<Itinerary> }) {
  const form = useApiForm({ schema: transportSchema, defaultValues: { mode: cost.mode, fromCityId: cost.fromCityId, toCityId: cost.toCityId, amount: cost.amount, currency: cost.currency, dayId: cost.dayId }, onSubmit: (values) => onMutate('patch', `/transport-costs/${cost.id}`, values) });
  return <li className="rounded-md border border-border p-3"><p className="mb-3 text-sm text-muted">Day {days.find((day) => day.id === cost.dayId)?.dayNumber ?? '—'}</p><form onSubmit={form.submit} noValidate className="space-y-3"><FormError form={form} /><div className="grid gap-3 sm:grid-cols-3"><FormField label="Mode" error={errorAt(form.formState.errors, 'mode')} required><Input {...form.register('mode')} maxLength={50} /></FormField><Controller name="fromCityId" control={form.control} render={({ field }) => <FormField label="From city" error={errorAt(form.formState.errors, 'fromCityId')} required><CityPicker {...field} /></FormField>} /><Controller name="toCityId" control={form.control} render={({ field }) => <FormField label="To city" error={errorAt(form.formState.errors, 'toCityId')} required><CityPicker {...field} /></FormField>} /></div><div className="grid gap-3 sm:grid-cols-3"><FormField label="Amount" error={errorAt(form.formState.errors, 'amount')} required><Input type="number" min={0} step="0.01" {...form.register('amount', { valueAsNumber: true })} /></FormField><Controller name="currency" control={form.control} render={({ field }) => <FormField label="Currency"><CurrencyPicker {...field} /></FormField>} /><FormField label="Assign to day"><Select {...form.register('dayId')}>{days.map((day) => <option key={day.id} value={day.id}>Day {day.dayNumber} · {cityLabel(cityNames, day.cityId)}</option>)}</Select></FormField></div><div className="flex gap-2"><SubmitButton form={form}>Save transport</SubmitButton><ConfirmButton title="Remove this transport cost?" confirmLabel="Remove transport" onConfirm={() => onMutate('delete', `/transport-costs/${cost.id}`)}>Delete</ConfirmButton></div></form></li>;
}

