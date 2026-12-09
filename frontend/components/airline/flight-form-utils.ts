// Owner: Member 3. FLT-03, FLT-04, FLT-05, FLT-06: types and pure helpers of the flight forms (no React, no Next.js),
// so they are unit-tested in tests/unit/airline-flight-forms.test.ts.
import { cabinLabel } from './airline-utils';

export const CABIN_CLASSES = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'] as const;
export type CabinClassName = (typeof CABIN_CLASSES)[number];

/** One cabin of GET /api/flights/:id (FLT-17). `seatsRemaining` = total - booked - held. */
export interface EditableCabin {
  id: string;
  cabinClass: string;
  price: number;
  seatsRemaining: number;
  seatsTotal: number;
  baggage: { freeBags: number; maxBagKg: number };
}

/** The parts of GET /api/flights/:id the moderator's flight page uses (public details, any status). */
export interface EditableFlight {
  id: string;
  flightNumber: string;
  status: string;
  bookable: boolean;
  airline: { id?: string; name: string; code: string };
  departure: { airport: { code: string; name: string; timezone: string }; at: string; local: string };
  arrival: { airport: { code: string; name: string; timezone: string }; at: string; local: string };
  durationMinutes: number;
  cabins: EditableCabin[];
}

/** Result of POST /api/flights/:id/cancel (FLT-06). */
export interface CancelFlightResult {
  flightId: string;
  status: string;
  expiredBookings: number;
  cancelledBookings: number;
  refundsCreated: number;
}

/** A Mongo ObjectId as text. Anything else in the URL is a 404 here instead of a 400 from the backend. */
export function isFlightId(value: string): boolean {
  return /^[a-f0-9]{24}$/i.test(value);
}

/** FLT-05, FLT-06: only Scheduled flights can be edited or cancelled. */
export function flightEditable(status: string): boolean {
  return status === 'SCHEDULED';
}

/** FLT-04: each cabin class can be used once per flight, so only the unused ones can still be added. */
export function availableCabinClasses(used: readonly string[]): CabinClassName[] {
  return CABIN_CLASSES.filter((cabinClass) => !used.includes(cabinClass));
}

/** Seats that are booked or on hold: the new seat total can never go below this (FLT-05, SEATS_BELOW_BOOKED). */
export function seatsInUse(cabin: Pick<EditableCabin, 'seatsTotal' | 'seatsRemaining'>): number {
  return Math.max(0, cabin.seatsTotal - cabin.seatsRemaining);
}

export interface ScheduleValues {
  departureAirport: string;
  arrivalAirport: string;
  departureLocal: string;
  arrivalLocal: string;
}

const SCHEDULE_KEYS = ['departureAirport', 'arrivalAirport', 'departureLocal', 'arrivalLocal'] as const;

/** The saved schedule as form values; the backend's `local` strings already are "YYYY-MM-DDTHH:mm" (GEN-06). */
export function scheduleInitial(flight: Pick<EditableFlight, 'departure' | 'arrival'>): ScheduleValues {
  return {
    departureAirport: flight.departure.airport.code,
    arrivalAirport: flight.arrival.airport.code,
    departureLocal: flight.departure.local,
    arrivalLocal: flight.arrival.local,
  };
}

/**
 * FLT-05: PATCH /api/flights/:id body with ONLY the fields that changed (the backend rejects an empty one with
 * NOTHING_TO_UPDATE, and unchanged airports must not trigger AIRPORTS_LOCKED). null = nothing changed.
 */
export function buildFlightUpdate(initial: ScheduleValues, next: ScheduleValues): Partial<ScheduleValues> | null {
  const changes: Partial<ScheduleValues> = {};
  for (const key of SCHEDULE_KEYS) {
    if (next[key] !== initial[key]) changes[key] = next[key];
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

export interface CabinValues {
  seatsTotal: number;
  price: number;
  freeBags: number;
  maxBagKg: number;
}

const CABIN_KEYS = ['seatsTotal', 'price', 'freeBags', 'maxBagKg'] as const;

export function cabinInitial(cabin: EditableCabin): CabinValues {
  return {
    seatsTotal: cabin.seatsTotal,
    price: cabin.price,
    freeBags: cabin.baggage.freeBags,
    maxBagKg: cabin.baggage.maxBagKg,
  };
}

/** The cabin as form text (the inputs hold text; the schema converts it to numbers). */
export function cabinFormDefaults(cabin: EditableCabin): Record<(typeof CABIN_KEYS)[number], string> {
  const values = cabinInitial(cabin);
  return {
    seatsTotal: String(values.seatsTotal),
    price: String(values.price),
    freeBags: String(values.freeBags),
    maxBagKg: String(values.maxBagKg),
  };
}

/** FLT-05: PATCH /api/flights/:id/cabins/:cabinId body with only the changed fields; null = nothing changed. */
export function buildCabinUpdate(initial: CabinValues, next: CabinValues): Partial<CabinValues> | null {
  const changes: Partial<CabinValues> = {};
  for (const key of CABIN_KEYS) {
    if (next[key] !== initial[key]) changes[key] = next[key];
  }
  return Object.keys(changes).length > 0 ? changes : null;
}

/** "Economy: 4 seats booked or on hold" (shown above a cabin's form). */
export function cabinUsageLine(cabin: Pick<EditableCabin, 'cabinClass' | 'seatsTotal' | 'seatsRemaining'>): string {
  const used = seatsInUse(cabin);
  return `${cabinLabel(cabin.cabinClass)}: ${used} of ${cabin.seatsTotal} seats booked or on hold`;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** The toast after a flight is cancelled (FLT-06): what happened to its bookings. */
export function describeCancelResult(result: Pick<CancelFlightResult, 'cancelledBookings' | 'expiredBookings'>): string {
  const parts: string[] = [];
  if (result.cancelledBookings > 0) parts.push(`${plural(result.cancelledBookings, 'confirmed booking')} cancelled and refunded`);
  if (result.expiredBookings > 0) parts.push(`${plural(result.expiredBookings, 'unpaid booking')} expired`);
  return parts.length > 0 ? `Flight cancelled: ${parts.join(', ')}.` : 'Flight cancelled. It had no bookings.';
}
