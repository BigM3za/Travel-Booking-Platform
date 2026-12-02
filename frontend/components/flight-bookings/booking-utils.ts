// Owner: Member 4. Pure flight-booking logic (no React, no Next.js) so it can be unit-tested on its own.
// The booking page, the passenger form and the summary all read the step and the countdown from here.

/**
 * The `[type]` segment of Member 6's checkout route (/checkout/[type]/[id]). It matches the backend
 * BookingType enum value for flights. Member 6's route is not merged yet: if it uses another value, change
 * it here only.
 */
export const CHECKOUT_BOOKING_TYPE = 'FLIGHT';

export function checkoutHref(bookingId: string): string {
  return `/checkout/${CHECKOUT_BOOKING_TYPE}/${encodeURIComponent(bookingId)}`;
}

export function bookingDetailsHref(bookingId: string): string {
  return `/bookings/flights/${encodeURIComponent(bookingId)}`;
}

/**
 * GET /api/flights/:id as the page receives it. The backend sends `_id`, but every API helper passes the
 * body through normalizeIds (lib/api/normalize.ts), so the flight, its airline and each cabin arrive with a
 * string `id` and no `_id`.
 */
export interface FlightCabin {
  id: string;
  cabinClass: string;
  price: number;
  seatsRemaining: number;
  baggage: { freeBags: number; maxBagKg: number };
}

export interface FlightAirport {
  code: string;
  name: string;
  cityId: string;
  timezone: string;
}

export interface FlightDetails {
  id: string;
  flightNumber: string;
  /** FLT-30: SCHEDULED, CANCELLED or DEPARTED. */
  status?: string;
  bookable: boolean;
  airline?: { id: string; name: string; code: string };
  departure: { airport: FlightAirport; at: string; local: string };
  arrival: { airport: FlightAirport; at: string; local: string };
  cabins: FlightCabin[];
}

/** One choice in the hold form's cabin dropdown; `id` is the cabinId sent to POST /flight-bookings/hold. */
export interface CabinOption {
  id: string;
  cabinClass: string;
  price: number;
  seatsRemaining: number;
}

export function toCabinOptions(flight: Pick<FlightDetails, 'cabins'> | null | undefined): CabinOption[] {
  return (flight?.cabins ?? []).map((cabin) => ({
    id: cabin.id,
    cabinClass: cabin.cabinClass,
    price: cabin.price,
    seatsRemaining: cabin.seatsRemaining,
  }));
}

/** The cabin asked for in the search (`?cabinClass=`), or the first one when none was asked for. */
export function chooseCabinByClass(flight: Pick<FlightDetails, 'cabins'>, cabinClass: string | undefined): FlightCabin | undefined {
  return cabinClass ? flight.cabins.find((cabin) => cabin.cabinClass === cabinClass) : flight.cabins[0];
}

export function findCabinById(flight: Pick<FlightDetails, 'cabins'> | null | undefined, cabinId: string | undefined): FlightCabin | undefined {
  return cabinId ? flight?.cabins.find((cabin) => cabin.id === cabinId) : undefined;
}

/** The POST /api/flight-bookings/hold body (HoldFlightBookingDto): ids come from the normalised `id` fields. */
export function buildHoldBody(input: {
  outbound: Pick<FlightDetails, 'id'>;
  outboundCabinId: string;
  returnFlight?: Pick<FlightDetails, 'id'> | null;
  returnCabinId?: string;
  counts: { adults: number; children: number; infants: number };
}) {
  const { outbound, outboundCabinId, returnFlight, returnCabinId, counts } = input;
  return {
    tripType: returnFlight ? ('ROUND_TRIP' as const) : ('ONE_WAY' as const),
    segments: [
      { flightId: outbound.id, cabinId: outboundCabinId },
      ...(returnFlight ? [{ flightId: returnFlight.id, cabinId: returnCabinId ?? '' }] : []),
    ],
    passengerCounts: { adults: counts.adults, children: counts.children, infants: counts.infants },
  };
}

export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
export type PassengerType = 'ADULT' | 'CHILD' | 'INFANT';

/** One leg of GET /api/flight-bookings/:id (FlightBookingSegmentSummaryDto). It has no cabinId. */
export interface BookingSegmentDetail {
  direction: 'OUTBOUND' | 'RETURN';
  flightId: string;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureAt: string;
  arrivalAt: string;
  /** Local time at the departure airport, e.g. "2026-12-01T10:00". */
  departureLocalTime: string | null;
  /** Local time at the arrival airport. */
  arrivalLocalTime: string | null;
  cabinClass: string;
}

/** A saved passenger. The backend never returns the document number. */
export interface BookingPassenger {
  type: PassengerType;
  fullName: string;
  dateOfBirth: string;
  extraBags: { weightKg: number }[];
}

/** GET /api/flight-bookings/:id (FlightBookingDetailDto), the fields this page uses. */
export interface BookingDetail {
  id: string;
  reference?: string;
  status: BookingStatus | string;
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  segments: BookingSegmentDetail[];
  passengerCounts: { adults: number; children: number; infants: number };
  passengers: BookingPassenger[];
  expiresAt: string;
  pricing: { fareTotal: number; baggageTotal: number; total: number; currency: string };
  /** UTC instant of the first departure (cancellation is blocked from then on). */
  firstDepartureAt?: string;
  confirmedAt?: string;
  completedAt?: string;
  /** PAY-03: the latest payment attempt, or null before one exists. */
  payment?: BookingPayment | null;
  /** PAY-03: the refund created by a cancellation; null when none (a 0% refund creates no record). */
  refund?: BookingRefund | null;
}

export interface BookingPayment {
  id: string;
  /** PENDING | SUCCEEDED | FAILED | CANCELLED */
  status: string;
  amount: number;
  currency: string;
  succeededAt?: string | null;
}

export interface BookingRefund {
  id: string;
  /** PENDING | REFUNDED | FAILED */
  status: string;
  amount: number;
  refundPercent: number;
  failureMessage?: string;
}

/** Back to /flights/[id]/book to finish a held booking (the page resumes from ?bookingId=). */
export function continueBookingHref(bookingId: string, outboundFlightId: string): string {
  return `/flights/${encodeURIComponent(outboundFlightId)}/book?bookingId=${encodeURIComponent(bookingId)}`;
}

export interface BaggageAllowance {
  freeBags: number;
  maxBagKg: number;
}

/**
 * What the page knows about each booked leg from GET /api/flights/:id (the booking itself has no baggage
 * allowance or IANA zones). Null when that flight could not be matched.
 */
export interface BookingLeg {
  direction: 'OUTBOUND' | 'RETURN';
  flightNumber: string;
  baggage: BaggageAllowance | null;
  departureTimeZone: string | null;
  arrivalTimeZone: string | null;
}

export type BookingStep = 'hold' | 'passengers' | 'summary' | 'expired' | 'confirmed' | 'closed';

/**
 * Which part of /flights/[id]/book to show, from the booking the backend returned (so a refresh resumes).
 * - no booking: choose seats and hold them
 * - pending and the hold time has passed (even if the backend has not marked it EXPIRED yet): expired
 * - pending, no passengers yet: passenger form; pending with passengers: summary
 * - CONFIRMED / COMPLETED: already confirmed (no payment actions)
 * - CANCELLED or anything else: closed (no payment actions)
 */
export function getBookingStep(booking: BookingDetail | null, now: Date = new Date()): BookingStep {
  if (!booking) return 'hold';
  if (booking.status === 'EXPIRED') return 'expired';
  if (booking.status === 'CONFIRMED' || booking.status === 'COMPLETED') return 'confirmed';
  if (booking.status !== 'PENDING_PAYMENT') return 'closed';
  if (!(Date.parse(booking.expiresAt) > now.getTime())) return 'expired';
  return booking.passengers.length === 0 ? 'passengers' : 'summary';
}

/** Whole seconds left until expiresAt (0 when it has passed or is missing/invalid). */
export function secondsUntil(expiresAt?: string | null, now: number = Date.now()): number {
  if (!expiresAt) return 0;
  const expires = Date.parse(expiresAt);
  if (!Number.isFinite(expires)) return 0;
  return Math.max(0, Math.ceil((expires - now) / 1000));
}

/** "mm:ss" (minutes keep counting past 59). */
export function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60).toString().padStart(2, '0');
  const remainder = (safe % 60).toString().padStart(2, '0');
  return `${minutes}:${remainder}`;
}

/** "2026-12-01 10:05" in UTC, or "soon" for an invalid value. */
export function formatExpiryUtc(expiresAt: string): string {
  const date = new Date(expiresAt);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 16).replace('T', ' ') : 'soon';
}

/** The traveller types the hold was made for, in order: adults, then children, then infants. */
export function travellerTypes(counts: BookingDetail['passengerCounts']): PassengerType[] {
  return [
    ...Array<PassengerType>(Math.max(0, counts.adults)).fill('ADULT'),
    ...Array<PassengerType>(Math.max(0, counts.children)).fill('CHILD'),
    ...Array<PassengerType>(Math.max(0, counts.infants)).fill('INFANT'),
  ];
}

/** The strictest bag weight limit across the booked legs (the backend checks every leg). */
export function strictestMaxBagKg(allowances: (BaggageAllowance | null | undefined)[]): number | null {
  const limits = allowances.filter((a): a is BaggageAllowance => Boolean(a)).map((a) => a.maxBagKg);
  return limits.length ? Math.min(...limits) : null;
}
