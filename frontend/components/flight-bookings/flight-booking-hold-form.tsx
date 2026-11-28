'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormError, FormField, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { apiClient, ApiError } from '@/lib/api/api-client';
import { formatMoney } from '@/lib/format/money';
import { formatCountdown, formatExpiryUtc, secondsUntil } from './booking-utils';

export interface FlightDetails {
  _id: string;
  flightNumber: string;
  bookable: boolean;
  departure: { airport: { code: string; name: string; cityId: string; timezone: string }; at: string; local: string };
  arrival: { airport: { code: string; name: string; cityId: string; timezone: string }; at: string; local: string };
  cabins: Array<{ _id: string; cabinClass: string; price: number; seatsRemaining: number; baggage: { freeBags: number; maxBagKg: number } }>;
}

interface CabinChoice { id: string; cabinClass: string; price: number; seatsRemaining: number }
interface PassengerCounts { adults: number; children: number; infants: number }
interface HoldSegment { direction: 'OUTBOUND' | 'RETURN'; flightId: string; cabinId: string; flightNumber: string }
/** POST /api/flight-bookings/hold response (FlightBookingHoldResponseDto), the fields this form uses. */
interface HoldBookingSummary {
  id: string;
  status: string;
  expiresAt: string;
  segments: HoldSegment[];
  passengerCounts: PassengerCounts;
  pricing: { total: number; currency: string };
}

function makeFormSchema(hasReturn: boolean) {
 return z.object({
  outboundCabinId: z.string().min(1, 'Choose an outbound cabin'),
  returnCabinId: z.string(),
  adults: z.number().int().min(1, 'At least 1 adult is required'),
  children: z.number().int().min(0, 'Children cannot be negative'),
  infants: z.number().int().min(0, 'Infants cannot be negative'),
}).superRefine((values, context) => {
  if (hasReturn && !values.returnCabinId) {
    context.addIssue({ code: 'custom', path: ['returnCabinId'], message: 'Choose a return cabin.' });
  }
  if (values.infants > values.adults) {
    context.addIssue({ code: 'custom', path: ['infants'], message: 'There cannot be more infants than adults.' });
  }
});
}

type FormValues = z.infer<ReturnType<typeof makeFormSchema>>;

export function FlightBookingHoldForm({
  outbound,
  outboundCabins,
  initialOutboundCabinId,
  returnFlight,
  returnCabins,
  initialReturnCabinId = '',
  initialCounts,
  initialBookingError,
}: {
  outbound: FlightDetails;
  outboundCabins: CabinChoice[];
  initialOutboundCabinId: string;
  returnFlight?: FlightDetails;
  returnCabins: CabinChoice[];
  initialReturnCabinId?: string;
  initialCounts: PassengerCounts;
  /** The page had a ?bookingId= but could not load it (not a 404): never create a second hold. */
  initialBookingError: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  // Set only by a successful hold below; an existing booking is shown by the page's later steps instead.
  const [booking, setBooking] = useState<HoldBookingSummary | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [expiredError, setExpiredError] = useState<string | null>(null);
  const hasReturn = Boolean(returnFlight);
  const initialValues = useMemo<FormValues>(() => ({
    outboundCabinId: initialOutboundCabinId,
    returnCabinId: hasReturn ? initialReturnCabinId : '',
    adults: initialCounts.adults,
    children: initialCounts.children,
    infants: initialCounts.infants,
  }), [hasReturn, initialCounts, initialOutboundCabinId, initialReturnCabinId]);

  const form = useApiForm({
    schema: makeFormSchema(hasReturn),
    defaultValues: initialValues,
    fieldMap: {
      'passengerCounts.adults': 'adults',
      'passengerCounts.children': 'children',
      'passengerCounts.infants': 'infants',
      'segments.0.cabinId': 'outboundCabinId',
      'segments.1.cabinId': 'returnCabinId',
    },
    onSubmit: async (values) => {
      if (booking) return;
      let result: HoldBookingSummary;
      try {
        result = await apiClient.post<HoldBookingSummary>('/flight-bookings/hold', {
          body: {
            tripType: hasReturn ? 'ROUND_TRIP' : 'ONE_WAY',
            segments: [
              { flightId: outbound._id, cabinId: values.outboundCabinId },
              ...(returnFlight ? [{ flightId: returnFlight._id, cabinId: values.returnCabinId }] : []),
            ],
            passengerCounts: { adults: values.adults, children: values.children, infants: values.infants },
          },
        });
      } catch (error) {
        if (error instanceof ApiError && ['HOLD_EXPIRED', 'BOOKING_HOLD_EXPIRED'].includes(error.code)) {
          setExpiredError(error.message);
          setRemainingSeconds(0);
          return;
        }
        throw error;
      }
      setBooking(result);
      setRemainingSeconds(secondsUntil(result.expiresAt));
      setExpiredError(null);
      const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
      params.set('bookingId', result.id);
      // A server render with ?bookingId= loads the booking and shows the passenger step (refresh-safe).
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
  });
  const { errors, isSubmitting } = form.formState;
  const selectedOutbound = outboundCabins.find((cabin) => cabin.id === form.watch('outboundCabinId'));
  const selectedReturn = returnCabins.find((cabin) => cabin.id === form.watch('returnCabinId'));

  const refreshCountdown = useCallback(() => setRemainingSeconds(secondsUntil(booking?.expiresAt)), [booking?.expiresAt]);
  useEffect(() => {
    if (!booking) return;
    const timer = window.setInterval(refreshCountdown, 1000);
    const onFocus = () => refreshCountdown();
    const onVisibility = () => { if (document.visibilityState === 'visible') refreshCountdown(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [booking, refreshCountdown]);

  useEffect(() => {
    if (!booking || remainingSeconds <= 0) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const confirmLink = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href]');
      if (!link || link.getAttribute('href')?.startsWith('#')) return;
      const leave = window.confirm('This seat hold will remain active until it expires. Leaving does not release the seats. Continue?');
      if (!leave) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', confirmLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', confirmLink, true);
    };
  }, [booking, remainingSeconds]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    void form.submit(event);
  }

  function startAgain() {
    const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
    params.delete('bookingId');
    setBooking(null);
    setExpiredError(null);
    setRemainingSeconds(0);
    window.history.replaceState(null, '', `${pathname}${params.size ? `?${params.toString()}` : ''}`);
  }

  const expired = Boolean(booking && remainingSeconds <= 0) || Boolean(expiredError);

  if (initialBookingError) {
    return <Card><CardTitle>Could not resume your hold</CardTitle><Alert tone="danger" className="mt-3">{initialBookingError}</Alert><p className="mt-3 text-sm text-muted">Your booking was not replaced with another hold.</p></Card>;
  }

  if (expired) {
    return <Card><CardTitle>Hold expired</CardTitle><Alert tone="warning" className="mt-3">{expiredError ?? 'The seat hold time has ended. These seats may no longer be reserved.'}</Alert><Button className="mt-4" onClick={startAgain}>Start again</Button></Card>;
  }

  if (booking) {
    return <Card aria-live="polite"><CardTitle>Seats held</CardTitle><p className="mt-2 text-sm text-muted">Your booking is saved. Continue to passenger details before the hold expires.</p><p className="mt-4 text-2xl font-semibold tabular-nums">{formatCountdown(remainingSeconds)}</p><p className="mt-1 text-xs text-muted">Time remaining · expires {formatExpiryUtc(booking.expiresAt)} UTC</p><p className="mt-4 text-sm">Booking ID: <span className="font-mono">{booking.id}</span></p></Card>;
  }

  return (
    <Card>
      <CardTitle>Choose seats and passengers</CardTitle>
      <p className="mt-2 text-sm text-muted">A successful hold reserves the seats until its expiry time. The API will validate availability and passenger rules.</p>
      {initialCounts.infants > initialCounts.adults && <Alert tone="warning" title="Passenger counts need attention" className="mt-4">There cannot be more infants than adults.</Alert>}
      {hasReturn && <p className="mt-3 text-xs text-muted">Return timing is checked by the booking service against the outbound arrival.</p>}
      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
        <FormError form={form} />
        <FormField label="Outbound cabin" error={errorAt(errors, 'outboundCabinId')} required>
          <Select {...form.register('outboundCabinId')}>
            {outboundCabins.map((cabin) => <option key={cabin.id} value={cabin.id}>{cabin.cabinClass.replaceAll('_', ' ')} · {cabin.seatsRemaining} seats · {formatMoney(cabin.price)}</option>)}
          </Select>
        </FormField>
        {hasReturn && (
          <FormField label="Return cabin" error={errorAt(errors, 'returnCabinId')} required>
            <Select {...form.register('returnCabinId')}>
              <option value="">Choose a return cabin</option>
              {returnCabins.map((cabin) => <option key={cabin.id} value={cabin.id}>{cabin.cabinClass.replaceAll('_', ' ')} · {cabin.seatsRemaining} seats · {formatMoney(cabin.price)}</option>)}
            </Select>
          </FormField>
        )}
        <div className="grid grid-cols-3 gap-3">
          <FormField label="Adults" error={errorAt(errors, 'adults')} required><Input type="number" min={1} step={1} inputMode="numeric" {...form.register('adults', { valueAsNumber: true })} /></FormField>
          <FormField label="Children" error={errorAt(errors, 'children')}><Input type="number" min={0} step={1} inputMode="numeric" {...form.register('children', { valueAsNumber: true })} /></FormField>
          <FormField label="Infants" error={errorAt(errors, 'infants')} hint="No more than adults"><Input type="number" min={0} step={1} inputMode="numeric" {...form.register('infants', { valueAsNumber: true })} /></FormField>
        </div>
        <p className="text-xs text-muted">Adults are 12+, children are 2–11, and infants are under 2. Each infant must travel with an adult.</p>
        {selectedOutbound && <p className="text-sm">Outbound fare {formatMoney(selectedOutbound.price)}{selectedReturn && <> · round-trip fare {formatMoney(selectedOutbound.price + selectedReturn.price)}</>}</p>}
        <Button type="submit" loading={isSubmitting} disabled={isSubmitting || !outbound.bookable || Boolean(returnFlight && !returnFlight.bookable)} fullWidth>
          {isSubmitting ? 'Holding seats…' : 'Hold seats'}
        </Button>
        {(!outbound.bookable || (returnFlight && !returnFlight.bookable)) && <Alert tone="warning" className="mt-2">One of these flights is no longer bookable. Return to flight search.</Alert>}
      </form>
    </Card>
  );
}
