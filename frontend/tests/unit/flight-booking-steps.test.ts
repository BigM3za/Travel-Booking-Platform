// FLT-19, FLT-21, FLT-22 (Member 4): which booking step to show, the hold countdown and the passenger rules.
// Pure logic only: no component, browser or backend.
import { expect, test } from '@playwright/test';
import {
  checkoutHref,
  formatCountdown,
  getBookingStep,
  secondsUntil,
  strictestMaxBagKg,
  travellerTypes,
  type BookingDetail,
} from '../../components/flight-bookings/booking-utils';
import { makePassengersFormSchema, passengerSchema } from '../../components/flight-bookings/passenger-schema';

const NOW = new Date('2030-06-10T12:00:00.000Z');

function booking(overrides: Partial<BookingDetail> = {}): BookingDetail {
  return {
    id: '665f1c2a8b7e4f0012345681',
    status: 'PENDING_PAYMENT',
    tripType: 'ONE_WAY',
    segments: [],
    passengerCounts: { adults: 1, children: 0, infants: 0 },
    passengers: [],
    expiresAt: '2030-06-10T12:10:00.000Z',
    pricing: { fareTotal: 200, baggageTotal: 0, total: 200, currency: 'USD' },
    ...overrides,
  };
}

const PASSENGER = { type: 'ADULT' as const, fullName: 'Test Passenger', dateOfBirth: '1998-04-15', extraBags: [] };

test.describe('getBookingStep', () => {
  test('no booking means the hold step', () => {
    expect(getBookingStep(null, NOW)).toBe('hold');
  });

  test('a pending hold without passengers shows the passenger form', () => {
    expect(getBookingStep(booking(), NOW)).toBe('passengers');
  });

  test('a pending hold with passengers shows the summary', () => {
    expect(getBookingStep(booking({ passengers: [PASSENGER] }), NOW)).toBe('summary');
  });

  test('a pending hold whose expiresAt has passed is expired even before the backend marks it', () => {
    expect(getBookingStep(booking({ expiresAt: '2030-06-10T11:59:59.000Z' }), NOW)).toBe('expired');
    expect(getBookingStep(booking({ expiresAt: '2030-06-10T11:59:59.000Z', passengers: [PASSENGER] }), NOW)).toBe('expired');
  });

  test('expiresAt exactly now counts as expired (same rule as the backend)', () => {
    expect(getBookingStep(booking({ expiresAt: NOW.toISOString() }), NOW)).toBe('expired');
  });

  test('an invalid expiresAt is treated as expired', () => {
    expect(getBookingStep(booking({ expiresAt: 'not a date' }), NOW)).toBe('expired');
  });

  test('EXPIRED status is expired', () => {
    expect(getBookingStep(booking({ status: 'EXPIRED' }), NOW)).toBe('expired');
  });

  test('CONFIRMED and COMPLETED are confirmed, never the payable summary', () => {
    expect(getBookingStep(booking({ status: 'CONFIRMED', passengers: [PASSENGER] }), NOW)).toBe('confirmed');
    expect(getBookingStep(booking({ status: 'COMPLETED', passengers: [PASSENGER], expiresAt: '2000-01-01T00:00:00.000Z' }), NOW)).toBe('confirmed');
  });

  test('CANCELLED or an unknown status is closed, never the payable summary', () => {
    expect(getBookingStep(booking({ status: 'CANCELLED', passengers: [PASSENGER] }), NOW)).toBe('closed');
    expect(getBookingStep(booking({ status: 'SOMETHING_NEW', passengers: [PASSENGER] }), NOW)).toBe('closed');
  });
});

test.describe('hold countdown', () => {
  const now = NOW.getTime();

  test('counts whole seconds down to zero', () => {
    expect(secondsUntil('2030-06-10T12:10:00.000Z', now)).toBe(600);
    expect(secondsUntil('2030-06-10T12:00:00.500Z', now)).toBe(1);
    expect(secondsUntil('2030-06-10T11:00:00.000Z', now)).toBe(0);
  });

  test('missing or invalid expiry gives zero', () => {
    expect(secondsUntil(undefined, now)).toBe(0);
    expect(secondsUntil(null, now)).toBe(0);
    expect(secondsUntil('not a date', now)).toBe(0);
  });

  test('formats as mm:ss', () => {
    expect(formatCountdown(600)).toBe('10:00');
    expect(formatCountdown(65)).toBe('01:05');
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-5)).toBe('00:00');
  });
});

test.describe('travellers and baggage', () => {
  test('one traveller per counted seat, adults first', () => {
    expect(travellerTypes({ adults: 2, children: 1, infants: 1 })).toEqual(['ADULT', 'ADULT', 'CHILD', 'INFANT']);
  });

  test('the strictest weight limit across legs applies', () => {
    expect(strictestMaxBagKg([{ freeBags: 1, maxBagKg: 23 }, { freeBags: 2, maxBagKg: 32 }])).toBe(23);
    expect(strictestMaxBagKg([null, { freeBags: 1, maxBagKg: 20 }])).toBe(20);
    expect(strictestMaxBagKg([null])).toBeNull();
  });

  test('checkout link uses the single checkout type constant', () => {
    expect(checkoutHref('665f1c2a8b7e4f0012345681')).toBe('/checkout/FLIGHT/665f1c2a8b7e4f0012345681');
  });
});

test.describe('passengerSchema', () => {
  const valid = { type: 'ADULT', fullName: 'Test Passenger', dateOfBirth: '1998-04-15', documentNumber: 'P1234567', extraBags: [] };

  test('accepts a complete adult without bags', () => {
    expect(passengerSchema.safeParse(valid).success).toBe(true);
  });

  test('requires a name and a document number', () => {
    expect(passengerSchema.safeParse({ ...valid, fullName: '   ' }).success).toBe(false);
    expect(passengerSchema.safeParse({ ...valid, documentNumber: '' }).success).toBe(false);
    expect(passengerSchema.safeParse({ ...valid, documentNumber: 'X'.repeat(31) }).success).toBe(false);
  });

  test('rejects a missing, impossible or future date of birth', () => {
    expect(passengerSchema.safeParse({ ...valid, dateOfBirth: '' }).success).toBe(false);
    expect(passengerSchema.safeParse({ ...valid, dateOfBirth: '2001-02-30' }).success).toBe(false);
    expect(passengerSchema.safeParse({ ...valid, dateOfBirth: '2999-01-01' }).success).toBe(false);
  });

  test('bag weights must be entered and positive', () => {
    expect(passengerSchema.safeParse({ ...valid, extraBags: [{ weightKg: 12.5 }] }).success).toBe(true);
    expect(passengerSchema.safeParse({ ...valid, extraBags: [{ weightKg: 0 }] }).success).toBe(false);
    expect(passengerSchema.safeParse({ ...valid, extraBags: [{ weightKg: -3 }] }).success).toBe(false);
    expect(passengerSchema.safeParse({ ...valid, extraBags: [{ weightKg: Number.NaN }] }).success).toBe(false);
  });

  test('the form schema puts an overweight bag error on that bag field', () => {
    const result = makePassengersFormSchema(23).safeParse({ passengers: [{ ...valid, extraBags: [{ weightKg: 10 }, { weightKg: 30 }] }] });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual(['passengers.0.extraBags.1.weightKg']);
    expect(makePassengersFormSchema(null).safeParse({ passengers: [{ ...valid, extraBags: [{ weightKg: 30 }] }] }).success).toBe(true);
  });
});
