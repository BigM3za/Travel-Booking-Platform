// Owner: Member 3. Unit tests of the airline dashboard's pure logic (FLT-01, FLT-08, FLT-09, FLT-30).
import { expect, test } from '@playwright/test';
import {
  cancellationPolicySchema,
  airlineProfileSchema,
  baggagePolicySchema,
} from '../../components/airline/airline-schemas';
import {
  cabinSummary,
  flightStatusBadge,
  flightsHref,
  flightsListParams,
  flightsListState,
  readFlightSearch,
  readFlightStatus,
  toBaggageForm,
  toTiersForm,
} from '../../components/airline/airline-utils';

test('reads the status from the URL and ignores anything else', () => {
  expect(readFlightStatus('scheduled')).toBe('SCHEDULED');
  expect(readFlightStatus(' Cancelled ')).toBe('CANCELLED');
  expect(readFlightStatus('DEPARTED')).toBe('DEPARTED');
  expect(readFlightStatus('landed')).toBeUndefined();
  expect(readFlightStatus(undefined)).toBeUndefined();
});

test('reads the flight-number search: trimmed, at most 8 characters', () => {
  expect(readFlightSearch('  MS7  ')).toBe('MS7');
  expect(readFlightSearch('ABCDEFGHIJ')).toBe('ABCDEFGH');
  expect(readFlightSearch('   ')).toBeUndefined();
  expect(readFlightSearch(undefined)).toBeUndefined();
});

test('builds list links that keep the filters and drop page 1', () => {
  expect(flightsHref({})).toBe('/airline/flights');
  expect(flightsHref({ status: 'SCHEDULED' })).toBe('/airline/flights?status=scheduled');
  expect(flightsHref({ status: 'CANCELLED', search: 'MS7', page: 3 })).toBe('/airline/flights?status=cancelled&search=MS7&page=3');
  expect(flightsHref({ search: 'MS7', page: 1 })).toBe('/airline/flights?search=MS7');
  expect(flightsListParams({})).toEqual({});
});

test('tells apart the empty list, no match and a page past the end', () => {
  expect(flightsListState({ items: [1], total: 1 }, false)).toBe('rows');
  expect(flightsListState({ items: [], total: 0 }, false)).toBe('empty');
  expect(flightsListState({ items: [], total: 0 }, true)).toBe('no-match');
  expect(flightsListState({ items: [], total: 12 }, true)).toBe('past-the-end');
});

test('labels the flight status and the cabins', () => {
  expect(flightStatusBadge('SCHEDULED')).toEqual({ label: 'Scheduled', tone: 'primary' });
  expect(flightStatusBadge('CANCELLED').tone).toBe('danger');
  expect(flightStatusBadge('SOMETHING_NEW')).toEqual({ label: 'SOMETHING_NEW', tone: 'neutral' });
  expect(cabinSummary({ cabinClass: 'PREMIUM_ECONOMY', seatsAvailable: 12, seatsTotal: 40 })).toBe(
    'Premium economy: 12 of 40 seats free',
  );
});

test('turns the saved policies into form text', () => {
  expect(toBaggageForm(undefined)).toEqual({ extraBagPrice: '', maxExtraBags: '' });
  expect(toBaggageForm({ extraBagPrice: 25.5, maxExtraBags: 2 })).toEqual({ extraBagPrice: '25.5', maxExtraBags: '2' });
  expect(
    toTiersForm([
      { daysBefore: 0, refundPercent: 0 },
      { daysBefore: 14, refundPercent: 100 },
      { daysBefore: 7, refundPercent: 50 },
    ]),
  ).toEqual([
    { daysBefore: '14', refundPercent: '100' },
    { daysBefore: '7', refundPercent: '50' },
    { daysBefore: '0', refundPercent: '0' },
  ]);
  expect(toTiersForm(undefined)).toEqual([]);
});

test('the profile schema upper-cases the code and mirrors the backend limits', () => {
  expect(airlineProfileSchema.parse({ name: '  EgyptAir ', code: ' ms ' })).toEqual({ name: 'EgyptAir', code: 'MS' });
  expect(airlineProfileSchema.safeParse({ name: '', code: 'MS' }).success).toBe(false);
  expect(airlineProfileSchema.safeParse({ name: 'A'.repeat(101), code: 'MS' }).success).toBe(false);
  expect(airlineProfileSchema.safeParse({ name: 'X', code: 'M' }).success).toBe(false);
  expect(airlineProfileSchema.safeParse({ name: 'X', code: 'ABCD' }).success).toBe(false);
  expect(airlineProfileSchema.safeParse({ name: 'X', code: 'M-' }).success).toBe(false);
});

test('the baggage schema turns text into numbers and refuses empty or zero values', () => {
  expect(baggagePolicySchema.parse({ extraBagPrice: '25.50', maxExtraBags: '2' })).toEqual({ extraBagPrice: 25.5, maxExtraBags: 2 });
  expect(baggagePolicySchema.parse({ extraBagPrice: '10', maxExtraBags: '0' })).toEqual({ extraBagPrice: 10, maxExtraBags: 0 });
  expect(baggagePolicySchema.safeParse({ extraBagPrice: '', maxExtraBags: '1' }).success).toBe(false);
  expect(baggagePolicySchema.safeParse({ extraBagPrice: '0', maxExtraBags: '1' }).success).toBe(false);
  expect(baggagePolicySchema.safeParse({ extraBagPrice: '5.123', maxExtraBags: '1' }).success).toBe(false);
  expect(baggagePolicySchema.safeParse({ extraBagPrice: '5', maxExtraBags: '' }).success).toBe(false);
  expect(baggagePolicySchema.safeParse({ extraBagPrice: '5', maxExtraBags: '1.5' }).success).toBe(false);
  expect(baggagePolicySchema.safeParse({ extraBagPrice: '5', maxExtraBags: '-1' }).success).toBe(false);
});

test('the cancellation schema accepts no tiers, converts numbers and refuses bad rows', () => {
  expect(cancellationPolicySchema.parse({ tiers: [] })).toEqual({ tiers: [] });
  expect(cancellationPolicySchema.parse({ tiers: [{ daysBefore: '7', refundPercent: '50' }] })).toEqual({
    tiers: [{ daysBefore: 7, refundPercent: 50 }],
  });
  expect(cancellationPolicySchema.safeParse({ tiers: [{ daysBefore: '', refundPercent: '50' }] }).success).toBe(false);
  expect(cancellationPolicySchema.safeParse({ tiers: [{ daysBefore: '7', refundPercent: '' }] }).success).toBe(false);
  expect(cancellationPolicySchema.safeParse({ tiers: [{ daysBefore: '7', refundPercent: '101' }] }).success).toBe(false);
  expect(cancellationPolicySchema.safeParse({ tiers: [{ daysBefore: '-1', refundPercent: '10' }] }).success).toBe(false);
  const tooMany = Array.from({ length: 21 }, (_, i) => ({ daysBefore: String(i), refundPercent: '10' }));
  expect(cancellationPolicySchema.safeParse({ tiers: tooMany }).success).toBe(false);
});
