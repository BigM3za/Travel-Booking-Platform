'use client';
// Owner: Member 6. HTL-16, HTL-18: assign the guests to each picked room, then hold ALL the rooms together for
// 10 minutes with one POST /api/hotel-bookings (one transaction on the backend: all rooms or none). On success
// the traveller goes to the shared checkout, which shows the hold countdown, the summary and the payment step.
//
// The checks here mirror the backend's (guests per room, at least one adult, child ages 0-17) so mistakes show
// next to the right field early; the backend checks them again, and its errors are shown too (GEN-02).
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useFieldArray, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { z } from 'zod';
import { checkoutHref } from '@/components/checkout/checkout-utils';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Money } from '@/components/ui/format';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api/api-client';
import {
  MAX_CHILD_AGE,
  buildHoldBody,
  defaultAdults,
  reservationAdultsError,
  roomGuestsError,
  type BookingRequest,
} from './booking-form-utils';

export interface PickedRoom {
  id: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  totalPrice: number;
}

function makeSchema(rooms: PickedRoom[]) {
  // An empty age is "not entered" (not 0), so the traveller has to type each child's age.
  const child = z.object({
    age: z.preprocess(
      (value) => (value === '' || value === undefined ? undefined : Number(value)),
      z.number({ error: 'Enter the age' }).int('Enter a whole number').min(0, 'Age 0 to 17').max(MAX_CHILD_AGE, 'Age 0 to 17'),
    ),
  });
  return z
    .object({
      rooms: z.array(
        z.object({
          roomId: z.string(),
          adults: z.coerce.number<string | number>().int('Enter a whole number').min(0, 'At least 0'),
          children: z.array(child),
        }),
      ),
    })
    .superRefine((values, ctx) => {
      values.rooms.forEach((room, i) => {
        const message = roomGuestsError(room.adults, room.children.length, rooms[i]?.maxOccupancy ?? 0);
        if (message) ctx.addIssue({ code: 'custom', path: ['rooms', i, 'adults'], message });
      });
      const adultsMessage = reservationAdultsError(values.rooms.map((room) => room.adults));
      if (adultsMessage) ctx.addIssue({ code: 'custom', path: ['rooms', 0, 'adults'], message: adultsMessage });
    });
}

export function HotelBookingForm({
  hotelId,
  request,
  rooms,
  currency,
}: {
  hotelId: string;
  request: BookingRequest;
  rooms: PickedRoom[];
  currency: string;
}) {
  const router = useRouter();
  const schema = useMemo(() => makeSchema(rooms), [rooms]);
  const adults = useMemo(() => defaultAdults(rooms.map((room) => room.maxOccupancy), request.guests), [rooms, request.guests]);

  const form = useApiForm({
    schema,
    defaultValues: { rooms: rooms.map((room, i) => ({ roomId: room.id, adults: adults[i], children: [] })) },
    onSubmit: async (values) => {
      const booking = await apiClient.post<{ id: string }>('/hotel-bookings', { body: buildHoldBody(hotelId, request, values.rooms) });
      router.push(checkoutHref('HOTEL', booking.id));
    },
  });
  const { errors } = form.formState;
  const total = Math.round(rooms.reduce((sum, room) => sum + Math.round(room.totalPrice * 100), 0)) / 100;

  return (
    <form onSubmit={form.submit} noValidate className="space-y-5">
      <FormError form={form} />
      {rooms.map((room, i) => (
        <Card key={room.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">{room.name}</h2>
            <span className="text-sm"><Money amount={room.totalPrice} currency={currency} /> for the stay</span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {room.type} · {room.beds} bed{room.beds === 1 ? '' : 's'} · sleeps up to {room.maxOccupancy} · <Money amount={room.pricePerNight} currency={currency} /> per night
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-[10rem_1fr]">
            <FormField label="Adults" error={errorAt(errors, `rooms.${i}.adults`)} required>
              <Input type="number" inputMode="numeric" min={0} max={room.maxOccupancy} {...form.register(`rooms.${i}.adults`)} />
            </FormField>
            <ChildrenFields roomIndex={i} control={form.control} register={form.register} errors={errors} maxOccupancy={room.maxOccupancy} />
          </div>
        </Card>
      ))}

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-muted">Total for {rooms.length} room{rooms.length === 1 ? '' : 's'}</p>
          <p className="text-xl font-semibold"><Money amount={total} currency={currency} /></p>
          <p className="text-xs text-subtle">The final amount is set by our server when the rooms are held.</p>
        </div>
        <SubmitButton form={form} className="sm:w-auto" fullWidth>
          Hold {rooms.length === 1 ? 'this room' : `these ${rooms.length} rooms`} for 10 minutes
        </SubmitButton>
      </Card>
      <p className="text-sm text-muted">
        Want different rooms? <Link href={`/hotels/${hotelId}?checkIn=${request.checkIn}&checkOut=${request.checkOut}&guests=${request.guests}`} className="text-primary underline">Back to the hotel</Link>
      </p>
    </form>
  );
}

type BookingSchema = ReturnType<typeof makeSchema>;
type BookingInput = z.input<BookingSchema>;
type BookingOutput = z.output<BookingSchema>;

function ChildrenFields({
  roomIndex,
  control,
  register,
  errors,
  maxOccupancy,
}: {
  roomIndex: number;
  control: Control<BookingInput, unknown, BookingOutput>;
  register: UseFormRegister<BookingInput>;
  errors: FieldErrors;
  maxOccupancy: number;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: `rooms.${roomIndex}.children` });
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Children <span className="font-normal text-muted">(age at check-in, 0 to {MAX_CHILD_AGE})</span></p>
      {fields.length === 0 && <p className="text-sm text-subtle">No children in this room.</p>}
      <ul className="space-y-2">
        {fields.map((field, c) => (
          <li key={field.id} className="flex items-end gap-2">
            <FormField label={`Child ${c + 1} age`} error={errorAt(errors, `rooms.${roomIndex}.children.${c}.age`)} className="w-36">
              <Input type="number" inputMode="numeric" min={0} max={MAX_CHILD_AGE} {...register(`rooms.${roomIndex}.children.${c}.age`)} />
            </FormField>
            <Button variant="ghost" size="sm" onClick={() => remove(c)} aria-label={`Remove child ${c + 1}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="secondary" size="sm" disabled={fields.length >= maxOccupancy} onClick={() => append({ age: '' })}>
        Add a child
      </Button>
    </div>
  );
}
