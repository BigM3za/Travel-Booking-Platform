'use client';
// Owner: Member 4. FLT-19: one block of details per traveller on the hold, with optional extra bags.
// POST /api/flight-bookings saves (or replaces, while the hold is pending) the passengers; then the server
// render shows the summary. Backend field errors (passengers.0.fullName) are shown under their fields.
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useFieldArray, type Control, type FieldErrors, type UseFormRegister } from 'react-hook-form';
import { Alert } from '@/components/ui/alert';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormError, FormField, errorAt, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { apiClient, ApiError } from '@/lib/api/api-client';
import {
  formatCountdown,
  formatExpiryUtc,
  strictestMaxBagKg,
  travellerTypes,
  type BookingDetail,
  type BookingLeg,
  type PassengerType,
} from './booking-utils';
import { makePassengersFormSchema, type PassengersFormValues } from './passenger-schema';
import { useHoldCountdown } from './use-hold-countdown';

const TYPE_LABEL: Record<PassengerType, string> = { ADULT: 'Adult', CHILD: 'Child', INFANT: 'Infant' };
const AGE_HINT = 'Adult 12+, child 2–11, infant under 2 on the departure date. The booking service checks it.';
const EXPIRED_CODES = ['HOLD_EXPIRED', 'BOOKING_HOLD_EXPIRED'];

function buildDefaults(booking: BookingDetail): PassengersFormValues {
  const types = travellerTypes(booking.passengerCounts);
  const saved = booking.passengers.length === types.length ? booking.passengers : [];
  return {
    passengers: types.map((type, index) => {
      const previous = saved[index];
      return {
        type: previous?.type ?? type,
        fullName: previous?.fullName ?? '',
        dateOfBirth: previous?.dateOfBirth ? String(previous.dateOfBirth).slice(0, 10) : '',
        // The backend never returns document numbers, so they are entered again when editing.
        documentNumber: '',
        extraBags: (previous?.extraBags ?? []).map((bag) => ({ weightKg: bag.weightKg })),
      };
    }),
  };
}

export function FlightPassengerForm({
  booking,
  legs,
  onSaved,
  onCancel,
}: {
  booking: BookingDetail;
  legs: BookingLeg[];
  /** Called after a successful save, before the page data is refreshed (e.g. to close an inline editor). */
  onSaved?: () => void;
  /** Shows a Cancel button (inline editing from the summary). */
  onCancel?: () => void;
}) {
  const router = useRouter();
  const [isRefreshing, startTransition] = useTransition();
  const [expiredError, setExpiredError] = useState<string | null>(null);
  const remainingSeconds = useHoldCountdown(booking.expiresAt);
  const maxBagKg = strictestMaxBagKg(legs.map((leg) => leg.baggage));
  const schema = useMemo(() => makePassengersFormSchema(maxBagKg), [maxBagKg]);
  const defaultValues = useMemo(() => buildDefaults(booking), [booking]);
  const editing = booking.passengers.length > 0;

  const form = useApiForm({
    schema,
    defaultValues,
    onSubmit: async (values) => {
      try {
        await apiClient.post('/flight-bookings', {
          body: {
            bookingId: booking.id,
            passengers: values.passengers.map((passenger) => ({
              type: passenger.type,
              fullName: passenger.fullName.trim(),
              dateOfBirth: passenger.dateOfBirth,
              documentNumber: passenger.documentNumber.trim(),
              extraBags: passenger.extraBags.map((bag) => ({ weightKg: bag.weightKg })),
            })),
          },
        });
      } catch (error) {
        if (error instanceof ApiError && EXPIRED_CODES.includes(error.code)) {
          setExpiredError(error.message);
          return;
        }
        throw error;
      }
      onSaved?.();
      startTransition(() => router.refresh());
    },
  });
  const { errors, isSubmitting } = form.formState;
  const { fields } = useFieldArray({ control: form.control, name: 'passengers' });
  const expired = remainingSeconds <= 0 || Boolean(expiredError);
  const pending = isSubmitting || isRefreshing;

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    void form.submit(event);
  }

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>{editing ? 'Edit passenger details' : 'Passenger details'}</CardTitle>
          <p className="mt-1 text-sm text-muted">Enter each traveller exactly as on their passport or ID.</p>
        </div>
        <HoldTimer remainingSeconds={remainingSeconds} expiresAt={booking.expiresAt} />
      </div>

      {expired && (
        <Alert tone="warning" title="Hold expired" className="mt-4">
          {expiredError ?? 'The seat hold time has ended, so these details can no longer be saved.'}{' '}
          <ButtonLink href="/flights" variant="ghost" size="sm" className="mt-2">Search flights again</ButtonLink>
        </Alert>
      )}

      <BaggageHints legs={legs} />

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
        <FormError form={form} />
        <fieldset disabled={expired || pending} className="space-y-5">
          {fields.map((field, index) => {
            const type = defaultValues.passengers[index]?.type ?? 'ADULT';
            return (
              <section key={field.id} aria-labelledby={`passenger-${index}-title`} className="rounded-md border border-border p-4">
                <h3 id={`passenger-${index}-title`} className="text-sm font-semibold">
                  Traveller {index + 1} · {TYPE_LABEL[type]}
                </h3>
                <input type="hidden" {...form.register(`passengers.${index}.type`)} />
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  <FormField label="Full name" error={errorAt(errors, `passengers.${index}.fullName`)} required className="sm:col-span-2">
                    <Input autoComplete="name" maxLength={150} {...form.register(`passengers.${index}.fullName`)} />
                  </FormField>
                  <FormField label="Date of birth" error={errorAt(errors, `passengers.${index}.dateOfBirth`)} hint={AGE_HINT} required>
                    <Input type="date" max={new Date().toISOString().slice(0, 10)} {...form.register(`passengers.${index}.dateOfBirth`)} />
                  </FormField>
                  <FormField
                    label="Passport or ID number"
                    error={errorAt(errors, `passengers.${index}.documentNumber`)}
                    hint={editing ? 'Enter it again: saved document numbers are never shown.' : undefined}
                    required
                  >
                    <Input autoComplete="off" maxLength={30} {...form.register(`passengers.${index}.documentNumber`)} />
                  </FormField>
                </div>
                <ExtraBagsSection passengerIndex={index} control={form.control} register={form.register} errors={errors} maxBagKg={maxBagKg} />
              </section>
            );
          })}
        </fieldset>

        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <Button type="submit" loading={pending} disabled={pending || expired} fullWidth>
            {pending ? 'Saving passengers…' : editing ? 'Save changes' : 'Continue to summary'}
          </Button>
          {onCancel && (
            <Button variant="secondary" onClick={onCancel} disabled={pending} fullWidth>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

function ExtraBagsSection({
  passengerIndex,
  control,
  register,
  errors,
  maxBagKg,
}: {
  passengerIndex: number;
  control: Control<PassengersFormValues>;
  register: UseFormRegister<PassengersFormValues>;
  errors: FieldErrors<PassengersFormValues>;
  maxBagKg: number | null;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: `passengers.${passengerIndex}.extraBags` });

  return (
    <div className="mt-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">Extra bags</p>
        <Button variant="ghost" size="sm" onClick={() => append({ weightKg: Number.NaN })}>
          Add a bag
        </Button>
      </div>
      {fields.length === 0 && <p className="mt-1 text-xs text-muted">No extra bags. Free allowance is shown above.</p>}
      <ul className="mt-2 space-y-3">
        {fields.map((field, bagIndex) => (
          <li key={field.id} className="flex items-end gap-2">
            <FormField
              label={`Bag ${bagIndex + 1} weight (kg)`}
              error={errorAt(errors, `passengers.${passengerIndex}.extraBags.${bagIndex}.weightKg`)}
              hint={maxBagKg !== null ? `Up to ${maxBagKg} kg` : undefined}
              required
              className="flex-1"
            >
              <Input
                type="number"
                inputMode="decimal"
                min={0.1}
                step={0.1}
                max={maxBagKg ?? undefined}
                {...register(`passengers.${passengerIndex}.extraBags.${bagIndex}.weightKg`, { valueAsNumber: true })}
              />
            </FormField>
            <Button variant="secondary" size="sm" className="mb-6" onClick={() => remove(bagIndex)} aria-label={`Remove bag ${bagIndex + 1}`}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {fields.length > 0 && <p className="mt-2 text-xs text-muted">The airline&apos;s limit on extra bags is checked when you save.</p>}
    </div>
  );
}

export function BaggageHints({ legs }: { legs: BookingLeg[] }) {
  const known = legs.filter((leg) => leg.baggage);
  if (known.length === 0) return null;
  return (
    <ul className="mt-4 space-y-1 rounded-md bg-primary-soft px-3 py-2 text-xs">
      {known.map((leg) => (
        <li key={leg.direction}>
          {leg.direction === 'OUTBOUND' ? 'Outbound' : 'Return'} {leg.flightNumber}: {leg.baggage!.freeBags} free bag
          {leg.baggage!.freeBags === 1 ? '' : 's'} per traveller, up to {leg.baggage!.maxBagKg} kg each
        </li>
      ))}
    </ul>
  );
}

export function HoldTimer({ remainingSeconds, expiresAt }: { remainingSeconds: number; expiresAt: string }) {
  return (
    <div className="text-right" aria-live="off">
      <p className="text-xl font-semibold tabular-nums" suppressHydrationWarning>
        {formatCountdown(remainingSeconds)}
      </p>
      <p className="text-xs text-muted">Hold expires {formatExpiryUtc(expiresAt)} UTC</p>
    </div>
  );
}
