// FLT-29 (Member 4): /airline/flights/[id]/bookings. Row mapping, status labels, sort and page links, the CSV
// link and the 403/404 handling. Pure logic only. The sample is a GET /api/flights/:id/bookings body with the
// backend's real values (upper-case enums, no booking id) passed through the real normalizeIds.
import { expect, test } from '@playwright/test';
import {
  MODERATOR_SORTS,
  cabinLabel,
  flightStatusBadge,
  moderatorErrorOutcome,
  moderatorListParams,
  moderatorListState,
  moderatorSortHref,
  passengerExportHref,
  readFlightId,
  readModeratorSort,
  seatsLeftLabel,
  toModeratorRows,
  type ModeratorBookingsPage,
} from '../../components/flight-bookings/moderator-bookings-utils';
import { toApiError } from '../../lib/api/errors';
import { normalizeIds } from '../../lib/api/normalize';
import { pageHref } from '../../lib/api/pagination';

const FLIGHT = '6b0dd6d2938bde4f5f2dab9c';
const PATH = `/airline/flights/${FLIGHT}/bookings`;

const sample = normalizeIds<ModeratorBookingsPage>({
  items: [
    {
      reference: 'FB-7KQ2MX',
      passengers: [
        { fullName: 'Sara Demo', type: 'ADULT' },
        { fullName: 'Baby Demo', type: 'INFANT' },
      ],
      cabins: ['PREMIUM_ECONOMY'],
      seats: 1,
      status: 'CONFIRMED',
    },
    { reference: 'FB-AAAAAA', passengers: [{ fullName: 'Omar Demo', type: 'ADULT' }], cabins: ['ECONOMY'], seats: 1, status: 'COMPLETED' },
    { reference: 'FB-BBBBBB', passengers: [{ fullName: 'Lina Demo', type: 'CHILD' }], cabins: ['ECONOMY', 'BUSINESS'], seats: 1, status: 'CANCELLED' },
  ],
  seatsRemaining: [
    { cabinClass: 'ECONOMY', seatsRemaining: 28 },
    { cabinClass: 'BUSINESS', seatsRemaining: 1 },
  ],
  page: 1,
  limit: 10,
  total: 3,
  totalPages: 1,
});

test.describe('rows', () => {
  const rows = toModeratorRows(sample.items);

  test('maps the reference, passengers, cabin and seats, and uses the reference as key', () => {
    expect(rows[0]).toEqual({
      key: 'FB-7KQ2MX',
      reference: 'FB-7KQ2MX',
      passengers: [
        { name: 'Sara Demo', type: 'adult' },
        { name: 'Baby Demo', type: 'infant' },
      ],
      cabin: 'Premium economy',
      seats: 1, // the infant has no seat
      status: { label: 'Confirmed', tone: 'success' },
    });
  });

  test('CONFIRMED is shown as Confirmed', () => {
    expect(sample.items[0].status).toBe('CONFIRMED');
    expect(rows[0].status).toEqual({ label: 'Confirmed', tone: 'success' });
  });

  test('COMPLETED is shown as Completed', () => {
    expect(sample.items[1].status).toBe('COMPLETED');
    expect(rows[1].status).toEqual({ label: 'Completed', tone: 'neutral' });
  });

  test('CANCELLED is shown as Cancelled', () => {
    expect(sample.items[2].status).toBe('CANCELLED');
    expect(rows[2].status).toEqual({ label: 'Cancelled', tone: 'danger' });
  });

  test('lists several cabins, and survives a missing reference or cabin with unique keys', () => {
    expect(rows[2].cabin).toBe('Economy, Business');
    const bare = { passengers: [], cabins: [], seats: 0, status: 'CANCELLED' };
    const [first, second] = toModeratorRows([bare, bare]);
    expect(first).toMatchObject({ reference: '—', cabin: '—' });
    expect(first.key).not.toBe(second.key);
  });
});

test('labels cabins, seats left and the flight status', () => {
  expect(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].map(cabinLabel)).toEqual(['Economy', 'Premium economy', 'Business', 'First']);
  expect([28, 1, 0].map(seatsLeftLabel)).toEqual(['28 seats left', '1 seat left', '0 seats left']);
  expect(flightStatusBadge('SCHEDULED')?.label).toBe('Scheduled');
  expect(flightStatusBadge('DEPARTED')?.label).toBe('Departed');
  expect(flightStatusBadge('CANCELLED')?.label).toBe('Flight cancelled');
  expect(flightStatusBadge(undefined)).toBeNull();
});

test.describe('sort and pages', () => {
  test('offers only sorts the backend allows and falls back to newest first', () => {
    const allowed = ['createdAt', 'status', 'reference']; // listForFlight's allowedSort; anything else is a 400
    for (const { sort } of MODERATOR_SORTS) {
      expect(allowed).toContain(sort.replace(/^-/, ''));
      expect(readModeratorSort(sort)).toBe(sort);
    }
    expect(readModeratorSort(undefined)).toBe('-createdAt');
    expect(readModeratorSort('price')).toBe('-createdAt');
  });

  test('page links keep the chosen sort', () => {
    expect(pageHref(PATH, moderatorListParams('status'), 2)).toBe(`${PATH}?sort=status&page=2`);
    expect(pageHref(PATH, moderatorListParams('status'), 1)).toBe(`${PATH}?sort=status`);
    expect(pageHref(PATH, moderatorListParams('-createdAt'), 2)).toBe(`${PATH}?page=2`);
  });

  test('changing the sort goes back to page 1', () => {
    expect(moderatorSortHref(FLIGHT, 'reference')).toBe(`${PATH}?sort=reference`);
    expect(moderatorSortHref(FLIGHT, '-createdAt')).toBe(PATH);
  });
});

test('builds the CSV link and accepts only a flight id, in lower case', () => {
  expect(passengerExportHref(FLIGHT)).toBe(`/api/flights/${FLIGHT}/passengers/export`);
  expect(readFlightId(FLIGHT.toUpperCase())).toBe(FLIGHT);
  expect(readFlightId('abc')).toBeNull();
  expect(readFlightId(`${FLIGHT}0`)).toBeNull();
});

test('tells an empty flight from a page past the end', () => {
  expect(moderatorListState(sample)).toBe('rows');
  expect(moderatorListState({ items: [], total: 0 })).toBe('empty');
  expect(moderatorListState({ items: [], total: 12 })).toBe('past-the-end');
});

test('shows the backend message for another airline, not-found for a missing flight, and passes other errors on', () => {
  const body = (code: string, message: string) => ({ code, message });
  expect(moderatorErrorOutcome(toApiError(403, body('PROVIDER_NOT_ASSIGNED', 'This provider is not assigned to you')))).toEqual({
    kind: 'forbidden',
    message: 'This provider is not assigned to you',
  });
  expect(moderatorErrorOutcome(toApiError(404, body('FLIGHT_NOT_FOUND', 'Flight not found')))).toEqual({ kind: 'not-found' });
  expect(moderatorErrorOutcome(toApiError(500, body('INTERNAL_ERROR', 'Something broke')))).toEqual({ kind: 'unexpected' });
  expect(moderatorErrorOutcome(new Error('boom'))).toEqual({ kind: 'unexpected' });
});
