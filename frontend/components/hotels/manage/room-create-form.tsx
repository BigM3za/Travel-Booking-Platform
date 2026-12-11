'use client';
// Owner: Member 5. HTL-03: add a room (POST /api/hotels/:id/rooms), then open its page to add bookable dates. The room
// number/name must be unique in the hotel (409 ROOM_NAME_TAKEN appears under the field, GEN-02).
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useRouter } from 'next/navigation';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import type { Room } from '../types';
import { roomCreateSchema } from './manage-utils';

export function RoomCreateForm({ hotelId }: { hotelId: string }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: roomCreateSchema,
    defaultValues: { name: '', type: '', beds: '1', maxOccupancy: '2', pricePerNight: '' },
    onSubmit: async (values) => {
      const room = await apiClient.post<Room>(`/hotels/${hotelId}/rooms`, { body: values });
      toast.success(`Room ${room.name} added. Now add the dates it can be booked.`);
      router.push(`/hotel/rooms/${room.id}`);
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate aria-label="Add a room" className="space-y-4">
      <FormError form={form} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Room number or name" error={errorAt(errors, 'name')} hint="Unique in your hotel, e.g. 101." required>
          <Input {...form.register('name')} maxLength={50} autoComplete="off" />
        </FormField>
        <FormField label="Type" error={errorAt(errors, 'type')} hint="e.g. Single, Double, Family Suite." required>
          <Input {...form.register('type')} maxLength={50} autoComplete="off" />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Beds" error={errorAt(errors, 'beds')} required>
          <Input {...form.register('beds')} inputMode="numeric" />
        </FormField>
        <FormField label="Max guests" error={errorAt(errors, 'maxOccupancy')} required>
          <Input {...form.register('maxOccupancy')} inputMode="numeric" />
        </FormField>
        <FormField label={`Price per night (${PLATFORM_CURRENCY})`} error={errorAt(errors, 'pricePerNight')} required>
          <Input {...form.register('pricePerNight')} inputMode="decimal" placeholder="90" />
        </FormField>
      </div>
      <SubmitButton form={form}>Add room</SubmitButton>
    </form>
  );
}
