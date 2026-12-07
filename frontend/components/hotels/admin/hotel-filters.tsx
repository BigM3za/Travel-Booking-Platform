'use client';
// Owner: Member 5. HTL-01: the filters of /admin/hotels: part of the name, country, city and sort. They live in the
// URL (the page reads them on the server), so this form only builds the link and opens it. The status tab is kept.
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { CityPicker, CountryPicker } from '@/components/ui/pickers';
import {
  HOTEL_SORTS,
  MAX_HOTEL_SEARCH,
  adminHotelsHref,
  readAdminHotelFilters,
  type AdminHotelFilters,
} from './admin-hotels';

export function HotelFilters({ filters }: { filters: AdminHotelFilters }) {
  const router = useRouter();
  const [search, setSearch] = useState(filters.search ?? '');
  const [countryCode, setCountryCode] = useState(filters.countryCode ?? '');
  const [cityId, setCityId] = useState(filters.cityId ?? '');
  const [sort, setSort] = useState<string>(filters.sort ?? 'name');
  const narrowed = !!(filters.search || filters.countryCode || filters.cityId || filters.sort);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The same reader as the page, so the link holds exactly what the page will use.
    const next = readAdminHotelFilters({ search, countryCode, cityId, sort });
    router.push(adminHotelsHref({ ...next, status: filters.status }));
  }

  return (
    <form onSubmit={apply} aria-label="Filter hotels" className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_11rem_11rem_auto] lg:items-end">
      <FormField label="Hotel name">
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          maxLength={MAX_HOTEL_SEARCH}
          placeholder="Part of the name"
        />
      </FormField>
      <FormField label="Country">
        <CountryPicker
          value={countryCode}
          placeholder="Any country"
          onChange={(event) => {
            setCountryCode(event.target.value);
            setCityId(''); // a city of the previous country no longer fits
          }}
        />
      </FormField>
      <FormField label="City">
        <CityPicker value={cityId} countryCode={countryCode} placeholder="Any city" onChange={(event) => setCityId(event.target.value)} />
      </FormField>
      <FormField label="Sort by">
        <Select value={sort} onChange={(event) => setSort(event.target.value)}>
          {HOTEL_SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </FormField>
      <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-1">
        <Button type="submit" variant="secondary">
          Apply
        </Button>
        {narrowed && (
          <ButtonLink href={adminHotelsHref({ status: filters.status })} variant="ghost">
            Clear filters
          </ButtonLink>
        )}
      </div>
    </form>
  );
}
