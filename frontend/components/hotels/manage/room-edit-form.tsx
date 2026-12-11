'use client';
// Owner: Member 5. HTL-05, HTL-06: edit a room's beds, occupancy and price (PATCH /api/hotels/:id/rooms/:roomId), and
// deactivate, reactivate or delete it. Price changes don't touch existing reservations (they keep their price). The
// backend refuses deactivation or deletion while the room has a Confirmed or Pending Payment reservation, and
// deletion of a room that was ever reserved: its message is shown in the dialog, never hidden.
import { PLATFORM_CURRENCY } from '@/lib/config/currency';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { useState } from 'react';
import type { Room } from '../types';
import { roomEditSchema } from './manage-utils';

export function RoomEditForm({ hotelId, room }: { hotelId: string; room: Room }) {
  const router = useRouter();
  const toast = useToast();
  const form = useApiForm({
    schema: roomEditSchema,
    defaultValues: {
      beds: String(room.beds),
      maxOccupancy: String(room.maxOccupancy),
      pricePerNight: String(room.pricePerNight),
    },
    onSubmit: async (values) => {
      await apiClient.patch(`/hotels/${hotelId}/rooms/${room.id}`, { body: values });
      toast.success('Room saved');
      router.refresh();
    },
  });
  const { errors } = form.formState;

  return (
    <form onSubmit={form.submit} noValidate aria-label="Edit room" className="space-y-4">
      <FormError form={form} />
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Beds" error={errorAt(errors, 'beds')} required>
          <Input {...form.register('beds')} inputMode="numeric" />
        </FormField>
        <FormField label="Max guests" error={errorAt(errors, 'maxOccupancy')} required>
          <Input {...form.register('maxOccupancy')} inputMode="numeric" />
        </FormField>
        <FormField label={`Price per night (${PLATFORM_CURRENCY})`} error={errorAt(errors, 'pricePerNight')} required>
          <Input {...form.register('pricePerNight')} inputMode="decimal" />
        </FormField>
      </div>
      <p className="text-xs text-subtle">A new price applies to new bookings only; existing reservations keep their price.</p>
      <SubmitButton form={form}>Save room</SubmitButton>
    </form>
  );
}

export function RoomStatusActions({ hotelId, room }: { hotelId: string; room: Room }) {
  const router = useRouter();
  const toast = useToast();
  const [reactivating, setReactivating] = useState(false);
  const [reactivateError, setReactivateError] = useState<string>();

  const reactivate = async () => {
    setReactivating(true);
    setReactivateError(undefined);
    try {
      await apiClient.patch(`/hotels/${hotelId}/rooms/${room.id}`, { body: { isActive: true } });
      toast.success(`Room ${room.name} is active again`);
      router.refresh();
    } catch (error) {
      setReactivateError(errorMessage(error));
    } finally {
      setReactivating(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {room.isActive ? (
          <ConfirmButton
            variant="secondary"
            title={`Deactivate room ${room.name}?`}
            description="It disappears from search and can't be booked until you reactivate it. This is refused while it has a Confirmed or Pending Payment reservation."
            confirmLabel="Deactivate room"
            successMessage={`Room ${room.name} deactivated`}
            onConfirm={async () => {
              await apiClient.patch(`/hotels/${hotelId}/rooms/${room.id}`, { body: { isActive: false } });
              router.refresh();
            }}
          >
            Deactivate room
          </ConfirmButton>
        ) : (
          <Button variant="secondary" onClick={reactivate} loading={reactivating}>
            Reactivate room
          </Button>
        )}
        <ConfirmButton
          title={`Delete room ${room.name}?`}
          description="The room and its dates are removed for good. Only a room that has never been reserved can be deleted; otherwise deactivate it."
          confirmLabel="Delete room"
          successMessage={`Room ${room.name} deleted`}
          onConfirm={async () => {
            await apiClient.delete(`/hotels/${hotelId}/rooms/${room.id}`);
            router.push('/hotel/rooms');
          }}
        >
          Delete room
        </ConfirmButton>
      </div>
      {reactivateError && (
        <p role="alert" className="text-sm text-danger">
          {reactivateError}
        </p>
      )}
    </div>
  );
}
