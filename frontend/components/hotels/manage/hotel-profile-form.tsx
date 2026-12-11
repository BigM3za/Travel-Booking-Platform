'use client';
// Owner: Member 5. HTL-01: one form for a hotel's name, address, city and country, description, star class and
// amenities, used twice: the moderator edits their hotel (HotelProfileForm, PATCH /api/hotels/:id) and an administrator
// creates a hotel (CreateHotelForm on /admin/hotels, POST /api/hotels). Backend errors appear next to the fields or at
// the top (GEN-02).
import { useRouter } from 'next/navigation';
import { Controller, useWatch } from 'react-hook-form';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Select, Textarea } from '@/components/ui/input';
import { CityPicker, CountryPicker } from '@/components/ui/pickers';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { hotelProfileSchema, type HotelProfileInput } from './manage-utils';

export interface HotelProfileValues {
  id: string;
  name: string;
  address: string;
  countryCode: string;
  cityId: string;
  description: string;
  starClass: number;
  amenities: string[];
}

/** The moderator's profile form for their ONE hotel. */
export function HotelProfileForm({ hotel }: { hotel: HotelProfileValues }) {
  return <HotelDetailsForm hotel={hotel} />;
}

/** The administrator's "new hotel" form. The moderator is assigned afterwards, under New moderator (ACC-13). */
export function CreateHotelForm() {
  return <HotelDetailsForm />;
}

const EMPTY_HOTEL: HotelProfileInput = {
  name: '',
  address: '',
  countryCode: '',
  cityId: '',
  description: '',
  starClass: '',
  amenities: '',
};

/** Without a hotel, the form creates one; with a hotel, it saves that hotel's profile. */
function HotelDetailsForm({ hotel }: { hotel?: HotelProfileValues }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: hotelProfileSchema,
    defaultValues: hotel
      ? {
          name: hotel.name,
          address: hotel.address,
          countryCode: hotel.countryCode,
          cityId: hotel.cityId,
          description: hotel.description,
          starClass: String(hotel.starClass),
          amenities: hotel.amenities.join('\n'),
        }
      : EMPTY_HOTEL,
    onSubmit: async (values) => {
      if (hotel) {
        await apiClient.patch(`/hotels/${hotel.id}`, { body: values });
        toast.success('Hotel profile saved');
      } else {
        await apiClient.post('/hotels', { body: values });
        toast.success(`${values.name} created. Assign its moderator under New moderator.`);
        form.reset(EMPTY_HOTEL);
      }
      router.refresh();
    },
  });
  const { errors } = form.formState;
  const countryCode = useWatch({ control: form.control, name: 'countryCode' });

  return (
    <form onSubmit={form.submit} noValidate aria-label={hotel ? 'Hotel profile' : 'New hotel'} className="space-y-4">
      <FormError form={form} />
      <FormField label="Hotel name" error={errorAt(errors, 'name')} required>
        <Input {...form.register('name')} maxLength={150} autoComplete="off" />
      </FormField>
      <FormField label="Address" error={errorAt(errors, 'address')} required>
        <Input {...form.register('address')} maxLength={300} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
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
            <FormField label="City" error={errorAt(errors, 'cityId')} required>
              <CityPicker {...field} countryCode={countryCode} placeholder="Choose a city" disabled={!countryCode} />
            </FormField>
          )}
        />
      </div>
      <FormField label="Star class" error={errorAt(errors, 'starClass')} required>
        <Select {...form.register('starClass')}>
          {!hotel && <option value="">Choose the star class</option>}
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={String(n)}>
              {n} {n === 1 ? 'star' : 'stars'}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField label="Description" error={errorAt(errors, 'description')} hint="Up to 5000 characters.">
        <Textarea rows={6} {...form.register('description')} />
      </FormField>
      <FormField
        label="Amenities"
        error={errorAt(errors, 'amenities')}
        hint="One per line (or separated by commas), up to 50, each up to 60 characters."
      >
        <Textarea rows={5} placeholder={'Free Wi-Fi\nPool\nBreakfast'} {...form.register('amenities')} />
      </FormField>
      <SubmitButton form={form}>{hotel ? 'Save profile' : 'Create hotel'}</SubmitButton>
    </form>
  );
}
