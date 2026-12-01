// FLT-25, GEN-11 (Member 4): /bookings/flights tabs, backend query, status badges, links and local times.
// Pure logic only. The sample is a GET /api/flight-bookings page passed through the real normalizeIds.
import { expect, test } from '@playwright/test';
import {
  BOOKING_LIST_TABS,
  EMPTY_STATES,
  airportZoneMap,
  bookingActions,
  bookingListQuery,
  bookingListTabHref,
  departureDisplay,
  passengerLabel,
  readBookingListTab,
  referenceLabel,
  routeLabel,
  statusBadge,
  type FlightBookingListItem,
} from '../../components/flight-bookings/booking-list-utils';
import { normalizeIds } from '../../lib/api/normalize';
import type { Paginated } from '../../lib/api/types';

const OUT = '6b0b505cd55a3c4ae558135a';
const BACK = '6b0b505cd55a3c4ae558136b';

function segment(direction: 'OUTBOUND' | 'RETURN', flightId: string, from: string, to: string) {
  return {
    direction,
    flightId,
    flightNumber: direction === 'OUTBOUND' ? 'SPX101' : 'SPX102',
    departureAirport: from,
    arrivalAirport: to,
    departureAt: '2030-06-10T06:00:00.000Z',
    arrivalAt: '2030-06-10T09:30:00.000Z',
    departureLocalTime: from === 'CAI' ? '2030-06-10T08:00' : '2030-06-10T10:00',
    arrivalLocalTime: '2030-06-10T13:30',
    cabinClass: 'PREMIUM_ECONOMY',
  };
}

// The backend's list rows already use `id`; normalizeIds keeps it (and would turn any `_id` into `id`).
const page = normalizeIds<Paginated<FlightBookingListItem>>({
  items: [
    { id: '665f1c2a8b7e4f0012345681', group: 'UPCOMING', status: 'PENDING_PAYMENT', tripType: 'ROUND_TRIP', segments: [segment('OUTBOUND', OUT, 'CAI', 'DXB'), segment('RETURN', BACK, 'DXB', 'CAI')], passengerCount: 2, currency: 'USD', total: 720, firstDepartureAt: '2030-06-10T06:00:00.000Z' },
    { _id: '665f1c2a8b7e4f0012345682', reference: 'FB-7KQ2MX', group: 'UPCOMING', status: 'CONFIRMED', tripType: 'ONE_WAY', segments: [segment('OUTBOUND', OUT, 'CAI', 'DXB')], passengerCount: 1, currency: 'USD', total: 180, firstDepartureAt: '2030-06-10T06:00:00.000Z' },
    { id: '665f1c2a8b7e4f0012345683', group: 'EXPIRED', status: 'EXPIRED', tripType: 'ONE_WAY', segments: [segment('OUTBOUND', OUT, 'CAI', 'DXB')], passengerCount: 1, currency: 'USD', total: 180, firstDepartureAt: '2030-06-10T06:00:00.000Z' },
  ],
  page: 1,
  limit: 10,
  total: 3,
  totalPages: 1,
});
const [pending, confirmed, expired] = page.items;

test.describe('tabs and the backend query', () => {
  test('reads ?group= in any case and falls back to Upcoming', () => {
    expect(readBookingListTab(undefined)).toBe('upcoming');
    expect(readBookingListTab('past')).toBe('past');
    expect(readBookingListTab('CANCELLED')).toBe('cancelled');
    expect(readBookingListTab(['expired', 'past'])).toBe('expired');
    expect(readBookingListTab('UPCOMING ')).toBe('upcoming');
    expect(readBookingListTab('everything')).toBe('upcoming');
  });

  test('maps each tab to the FlightBookingListQueryDto names (group or status=EXPIRED, sort, page)', () => {
    expect(bookingListQuery('upcoming', 1)).toEqual({ group: 'UPCOMING', sort: 'firstDepartureAt', page: 1 });
    expect(bookingListQuery('past', 3)).toEqual({ group: 'PAST', sort: '-firstDepartureAt', page: 3 });
    expect(bookingListQuery('cancelled', 2)).toEqual({ group: 'CANCELLED', sort: '-firstDepartureAt', page: 2 });
    expect(bookingListQuery('expired', 1)).toEqual({ status: 'EXPIRED', sort: '-firstDepartureAt', page: 1 });
    expect(bookingListQuery('expired', 1)).not.toHaveProperty('group');
    expect(bookingListQuery('past', 0).page).toBe(1);
    expect(bookingListQuery('past', 1.5).page).toBe(1);
  });

  test('every tab has its own URL and its own empty state', () => {
    expect(BOOKING_LIST_TABS.map((item) => bookingListTabHref(item.tab))).toEqual([
      '/bookings/flights',
      '/bookings/flights?group=past',
      '/bookings/flights?group=cancelled',
      '/bookings/flights?group=expired',
    ]);
    const titles = BOOKING_LIST_TABS.map((item) => EMPTY_STATES[item.tab].title);
    expect(new Set(titles).size).toBe(4);
  });
});

test.describe('status badge and card link', () => {
  test('labels and colours each lifecycle status (GEN-11)', () => {
    expect(statusBadge('PENDING_PAYMENT')).toEqual({ label: 'Awaiting payment', tone: 'warning' });
    expect(statusBadge('CONFIRMED')).toEqual({ label: 'Confirmed', tone: 'success' });
    expect(statusBadge('COMPLETED')).toEqual({ label: 'Completed', tone: 'neutral' });
    expect(statusBadge('CANCELLED')).toEqual({ label: 'Cancelled', tone: 'danger' });
    expect(statusBadge('EXPIRED')).toEqual({ label: 'Hold expired', tone: 'neutral' });
    expect(statusBadge('SOMETHING_NEW')).toEqual({ label: 'Something new', tone: 'neutral' });
  });

  test('a pending hold continues on the booking page with its outbound flight id, and also links to details', () => {
    expect(pending.id).toBe('665f1c2a8b7e4f0012345681');
    expect(bookingActions(pending)).toEqual([
      { kind: 'continue', href: `/flights/${OUT}/book?bookingId=665f1c2a8b7e4f0012345681`, label: 'Continue booking' },
      { kind: 'details', href: '/bookings/flights/665f1c2a8b7e4f0012345681', label: 'View details' },
    ]);
    const returnFirst = { ...pending, segments: [...pending.segments].reverse() };
    expect(bookingActions(returnFirst)[0]).toMatchObject({ href: `/flights/${OUT}/book?bookingId=665f1c2a8b7e4f0012345681` });
    expect(bookingActions({ ...pending, segments: [] })).toEqual([
      { kind: 'details', href: '/bookings/flights/665f1c2a8b7e4f0012345681', label: 'View details' },
    ]);
  });

  test('confirmed, completed, cancelled and expired link to details only; an unknown status has no link', () => {
    expect(confirmed.id).toBe('665f1c2a8b7e4f0012345682');
    expect(bookingActions(confirmed)).toEqual([{ kind: 'details', href: '/bookings/flights/665f1c2a8b7e4f0012345682', label: 'View details' }]);
    for (const status of ['COMPLETED', 'CANCELLED']) {
      expect(bookingActions({ ...confirmed, status }).map((link) => link.kind)).toEqual(['details']);
    }
    expect(bookingActions(expired)).toEqual([{ kind: 'details', href: '/bookings/flights/665f1c2a8b7e4f0012345683', label: 'View details' }]);
    expect(bookingActions({ ...confirmed, status: 'SOMETHING_NEW' })).toEqual([]);
  });
});

test.describe('reference line', () => {
  test('shows the reference, or "No reference yet" before payment (the badge alone says "Awaiting payment")', () => {
    expect(referenceLabel(confirmed.reference)).toEqual({ text: 'Reference', reference: 'FB-7KQ2MX' });
    expect(referenceLabel(pending.reference)).toEqual({ text: 'No reference yet', reference: null });
    expect(referenceLabel('   ')).toEqual({ text: 'No reference yet', reference: null });
    expect(referenceLabel(pending.reference).text).not.toBe(statusBadge(pending.status).label);
  });
});

test.describe('route, travellers and local departure time', () => {
  test('route label for one way and round trip', () => {
    expect(routeLabel(confirmed.segments)).toBe('CAI → DXB');
    expect(routeLabel(pending.segments)).toBe('CAI ⇄ DXB');
    expect(routeLabel([])).toBe('Flight booking');
    expect(passengerLabel(1)).toBe('1 traveller');
    expect(passengerLabel(3)).toBe('3 travellers');
  });

  test('uses the airport zone when the lookup has it, else the local string with the airport code, else UTC', () => {
    const zones = airportZoneMap(normalizeIds([{ _id: 'CAI', iataCode: 'CAI', timezone: 'Africa/Cairo' }, { _id: 'X', iataCode: 'XXX', timezone: '' }]));
    expect(zones.get('CAI')).toBe('Africa/Cairo');
    expect(zones.has('XXX')).toBe(false);

    const [out, back] = pending.segments;
    expect(departureDisplay(out, zones)).toEqual({ kind: 'zone', at: '2030-06-10T06:00:00.000Z', timeZone: 'Africa/Cairo' });
    expect(departureDisplay(back, zones)).toEqual({ kind: 'local', text: '2030-06-10 10:00', label: 'DXB local' });
    expect(departureDisplay(out, new Map())).toEqual({ kind: 'local', text: '2030-06-10 08:00', label: 'CAI local' });
    expect(departureDisplay({ ...back, departureLocalTime: null }, new Map())).toEqual({ kind: 'utc', at: '2030-06-10T06:00:00.000Z' });
  });
});
