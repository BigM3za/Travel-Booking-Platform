// FLT-19, FLT-21, FLT-22 (Member 4): which booking step to show, the hold countdown and the passenger rules.
// Pure logic only: no component, browser or backend.
import { expect, test } from '@playwright/test';
import {
  buildHoldBody,
  checkoutHref,
  chooseCabinByClass,
  findCabinById,
  formatCountdown,
  getBookingStep,
  secondsUntil,
  strictestMaxBagKg,
  toCabinOptions,
  travellerTypes,
  type BookingDetail,
  type FlightDetails,
} from '../../components/flight-bookings/booking-utils';
import { makePassengersFormSchema, passengerSchema } from '../../components/flight-bookings/passenger-schema';
import { normalizeIds } from '../../lib/api/normalize';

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

test.describe('flight details as the page receives them (normalised ids)', () => {
  // GET /api/flights/:id as the backend sends it (FlightDetailsDto): `_id` on the flight, airline and cabins.
  // serverFetch/apiClient pass it through normalizeIds, so the page must read `id`, never `_id`.
  const raw = {
    _id: '6720f1c2a1b2c3d4e5f60718',
    flightNumber: 'MS777',
    status: 'SCHEDULED',
    bookable: true,
    airline: { _id: '6720f1c2a1b2c3d4e5f60700', name: 'EgyptAir', code: 'MS', logoUrl: null, isActive: true },
    departure: { airport: { code: 'CAI', name: 'Cairo', cityId: 'cairo', countryCode: 'EG', timezone: 'Africa/Cairo' }, at: '2030-06-10T08:00:00.000Z', local: '2030-06-10T11:00' },
    arrival: { airport: { code: 'DXB', name: 'Dubai', cityId: 'dubai', countryCode: 'AE', timezone: 'Asia/Dubai' }, at: '2030-06-10T12:00:00.000Z', local: '2030-06-10T16:00' },
    cabins: [
      { _id: '6720f1c2a1b2c3d4e5f60799', cabinClass: 'ECONOMY', price: 250, seatsRemaining: 3, seatsTotal: 180, baggage: { freeBags: 1, maxBagKg: 23 } },
      { _id: '6720f1c2a1b2c3d4e5f6079a', cabinClass: 'BUSINESS', price: 900, seatsRemaining: 2, seatsTotal: 20, baggage: { freeBags: 2, maxBagKg: 32 } },
    ],
  };
  const flight = normalizeIds<FlightDetails>(raw);

  test('the normalised payload has id on the flight, the airline and every cabin, and no _id', () => {
    expect(flight.id).toBe('6720f1c2a1b2c3d4e5f60718');
    expect(flight.airline?.id).toBe('6720f1c2a1b2c3d4e5f60700');
    expect(flight.cabins.map((cabin) => cabin.id)).toEqual(['6720f1c2a1b2c3d4e5f60799', '6720f1c2a1b2c3d4e5f6079a']);
    expect(JSON.stringify(flight)).not.toContain('"_id"');
  });

  test('cabin options carry the real cabin id (unique, never undefined)', () => {
    const options = toCabinOptions(flight);
    expect(options).toEqual([
      { id: '6720f1c2a1b2c3d4e5f60799', cabinClass: 'ECONOMY', price: 250, seatsRemaining: 3 },
      { id: '6720f1c2a1b2c3d4e5f6079a', cabinClass: 'BUSINESS', price: 900, seatsRemaining: 2 },
    ]);
    expect(new Set(options.map((option) => option.id)).size).toBe(options.length);
    expect(toCabinOptions(undefined)).toEqual([]);
  });

  test('the default cabin follows ?cabinClass=, whatever the cabin order', () => {
    expect(chooseCabinByClass(flight, 'ECONOMY')?.id).toBe('6720f1c2a1b2c3d4e5f60799');
    expect(chooseCabinByClass({ cabins: [...flight.cabins].reverse() }, 'ECONOMY')?.id).toBe('6720f1c2a1b2c3d4e5f60799');
    expect(chooseCabinByClass(flight, 'BUSINESS')?.id).toBe('6720f1c2a1b2c3d4e5f6079a');
    expect(chooseCabinByClass(flight, undefined)?.cabinClass).toBe('ECONOMY');
    expect(chooseCabinByClass(flight, 'FIRST')).toBeUndefined();
  });

  test('the return cabin is found by its id', () => {
    expect(findCabinById(flight, '6720f1c2a1b2c3d4e5f6079a')?.cabinClass).toBe('BUSINESS');
    expect(findCabinById(flight, 'missing')).toBeUndefined();
    expect(findCabinById(undefined, '6720f1c2a1b2c3d4e5f6079a')).toBeUndefined();
  });

  test('the hold body sends the real flight and cabin ids for both legs', () => {
    const returnFlight = normalizeIds<FlightDetails>({ ...raw, _id: '6720f1c2a1b2c3d4e5f60719' });
    const counts = { adults: 2, children: 1, infants: 0 };
    expect(buildHoldBody({ outbound: flight, outboundCabinId: '6720f1c2a1b2c3d4e5f60799', counts })).toEqual({
      tripType: 'ONE_WAY',
      segments: [{ flightId: '6720f1c2a1b2c3d4e5f60718', cabinId: '6720f1c2a1b2c3d4e5f60799' }],
      passengerCounts: counts,
    });
    const roundTrip = buildHoldBody({ outbound: flight, outboundCabinId: '6720f1c2a1b2c3d4e5f60799', returnFlight, returnCabinId: '6720f1c2a1b2c3d4e5f6079a', counts });
    expect(roundTrip.tripType).toBe('ROUND_TRIP');
    expect(roundTrip.segments).toEqual([
      { flightId: '6720f1c2a1b2c3d4e5f60718', cabinId: '6720f1c2a1b2c3d4e5f60799' },
      { flightId: '6720f1c2a1b2c3d4e5f60719', cabinId: '6720f1c2a1b2c3d4e5f6079a' },
    ]);
    for (const segment of roundTrip.segments) {
      expect(segment.flightId).toMatch(/^[a-f\d]{24}$/);
      expect(segment.cabinId).toMatch(/^[a-f\d]{24}$/);
    }
  });
});
