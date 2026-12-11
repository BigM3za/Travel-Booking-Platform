// Owner: Member 4. FLT-25, GEN-11: pure logic for /bookings/flights (no React, no Next.js), unit-tested.
// The list's state lives in the URL (?group=past&page=2); these helpers turn it into the backend query
// (FlightBookingListQueryDto) and decide what each card shows.
import { bookingDetailsHref, continueBookingHref } from './booking-utils';

/** One item of GET /api/flight-bookings (FlightBookingListItemDto), after normalizeIds. No expiresAt. */
export interface FlightBookingListSegment {
  direction: 'OUTBOUND' | 'RETURN';
  flightId: string;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureAt: string;
  arrivalAt: string;
  /** Local time at the departure airport, "YYYY-MM-DDTHH:mm" (no zone), or null. */
  departureLocalTime: string | null;
  arrivalLocalTime: string | null;
  cabinClass: string;
}

export interface FlightBookingListItem {
  id: string;
  reference?: string;
  group: 'UPCOMING' | 'PAST' | 'CANCELLED' | 'EXPIRED';
  status: string;
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  segments: FlightBookingListSegment[];
  passengerCount: number;
  currency: string;
  total: number;
  firstDepartureAt: string;
}

export type BookingListTab = 'upcoming' | 'past' | 'cancelled' | 'expired';

export const BOOKING_LIST_PATH = '/bookings/flights';

export const BOOKING_LIST_TABS: { tab: BookingListTab; label: string }[] = [
  { tab: 'upcoming', label: 'Upcoming' },
  { tab: 'past', label: 'Past' },
  { tab: 'cancelled', label: 'Cancelled' },
  { tab: 'expired', label: 'Expired' },
];

/** ?group= from the URL (any case); anything else is the default tab, Upcoming. */
export function readBookingListTab(value: string | string[] | undefined): BookingListTab {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase();
  return BOOKING_LIST_TABS.some((item) => item.tab === raw) ? (raw as BookingListTab) : 'upcoming';
}

/**
 * The GET /api/flight-bookings query for a tab (A-36, A-422). The backend takes group=UPCOMING|PAST|CANCELLED,
 * or status=EXPIRED (then group is ignored). Upcoming shows the soonest trip first, the others the latest first.
 */
export function bookingListQuery(tab: BookingListTab, page: number): Record<string, string | number> {
  const safePage = Number.isInteger(page) && page >= 1 ? page : 1;
  switch (tab) {
    case 'past':
      return { group: 'PAST', sort: '-firstDepartureAt', page: safePage };
    case 'cancelled':
      return { group: 'CANCELLED', sort: '-firstDepartureAt', page: safePage };
    case 'expired':
      return { status: 'EXPIRED', sort: '-firstDepartureAt', page: safePage };
    default:
      return { group: 'UPCOMING', sort: 'firstDepartureAt', page: safePage };
  }
}

/** The tab's own URL, page 1. Upcoming is the bare path. */
export function bookingListTabHref(tab: BookingListTab): string {
  return tab === 'upcoming' ? BOOKING_LIST_PATH : `${BOOKING_LIST_PATH}?group=${tab}`;
}

export const EMPTY_STATES: Record<BookingListTab, { title: string; description: string }> = {
  upcoming: {
    title: 'No upcoming trips',
    description: 'Flights you book appear here until they depart. A booking awaiting payment is listed here while its seats are held.',
  },
  past: { title: 'No past trips', description: 'Your flights appear here after they depart.' },
  cancelled: { title: 'No cancelled bookings', description: 'Bookings that you or the airline cancel appear here.' },
  expired: {
    title: 'No expired holds',
    description: 'A hold that runs out before payment appears here. Its seats were released, so book again to travel.',
  },
};

export type BadgeTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';

/** GEN-11 lifecycle status as a label and a badge colour. */
export function statusBadge(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'PENDING_PAYMENT':
      return { label: 'Awaiting payment', tone: 'warning' };
    case 'CONFIRMED':
      return { label: 'Confirmed', tone: 'success' };
    case 'COMPLETED':
      return { label: 'Completed', tone: 'neutral' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'danger' };
    case 'EXPIRED':
      return { label: 'Hold expired', tone: 'neutral' };
    default: {
      const text = status.replaceAll('_', ' ').toLowerCase();
      return { label: text ? text[0].toUpperCase() + text.slice(1) : 'Unknown', tone: 'neutral' };
    }
  }
}

export interface BookingLink {
  kind: 'continue' | 'details';
  href: string;
  label: string;
}

const DETAIL_STATUSES = new Set(['PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'EXPIRED']);

/**
 * What a card links to (A-421, A-424). PENDING_PAYMENT: "Continue booking" back to the booking page (the backend
 * expires stale holds before listing, so a pending item was valid when the page loaded) and "View details".
 * CONFIRMED, COMPLETED, CANCELLED and EXPIRED: "View details". An unknown status: no link.
 */
export function bookingActions(item: Pick<FlightBookingListItem, 'id' | 'status' | 'segments'>): BookingLink[] {
  if (!DETAIL_STATUSES.has(item.status)) return [];
  const links: BookingLink[] = [];
  if (item.status === 'PENDING_PAYMENT') {
    const outbound = outboundSegment(item.segments);
    if (outbound) links.push({ kind: 'continue', href: continueBookingHref(item.id, outbound.flightId), label: 'Continue booking' });
  }
  links.push({ kind: 'details', href: bookingDetailsHref(item.id), label: 'View details' });
  return links;
}

export function outboundSegment<T extends { direction: string }>(segments: T[]): T | undefined {
  return segments.find((segment) => segment.direction === 'OUTBOUND') ?? segments[0];
}

/** "CAI → DXB" for one way, "CAI ⇄ DXB" for a round trip back to the start. */
export function routeLabel(segments: FlightBookingListSegment[]): string {
  const outbound = outboundSegment(segments);
  if (!outbound) return 'Flight booking';
  const back = segments.find((segment) => segment.direction === 'RETURN');
  const roundTrip = back && back.departureAirport === outbound.arrivalAirport && back.arrivalAirport === outbound.departureAirport;
  return `${outbound.departureAirport} ${roundTrip ? '⇄' : '→'} ${outbound.arrivalAirport}`;
}

/** Airport code -> IANA zone, from GET /api/airports (every page). */
export function airportZoneMap(airports: { iataCode: string; timezone: string }[]): Map<string, string> {
  return new Map(airports.filter((airport) => airport.iataCode && airport.timezone).map((airport) => [airport.iataCode, airport.timezone]));
}

export type DepartureDisplay =
  | { kind: 'zone'; at: string; timeZone: string }
  | { kind: 'local'; text: string; label: string }
  | { kind: 'utc'; at: string };

/**
 * How to show a time in its airport's local time (GEN-06): with the airport's IANA zone when the lookup knows
 * it, else the backend's local string labelled with the airport code ("CAI local"), else UTC.
 */
export function airportTimeDisplay(at: string, local: string | null, airport: string, zones: Map<string, string>): DepartureDisplay {
  const timeZone = zones.get(airport);
  if (timeZone) return { kind: 'zone', at, timeZone };
  if (local) return { kind: 'local', text: local.replace('T', ' '), label: `${airport} local` };
  return { kind: 'utc', at };
}

export function departureDisplay(segment: FlightBookingListSegment, zones: Map<string, string>): DepartureDisplay {
  return airportTimeDisplay(segment.departureAt, segment.departureLocalTime, segment.departureAirport, zones);
}

/** The reference line: the booking reference, or "No reference yet" before one is issued. */
export function referenceLabel(reference: string | null | undefined): { text: string; reference: string | null } {
  const value = reference?.trim();
  return value ? { text: 'Reference', reference: value } : { text: 'No reference yet', reference: null };
}

export function passengerLabel(count: number): string {
  return `${count} traveller${count === 1 ? '' : 's'}`;
}
