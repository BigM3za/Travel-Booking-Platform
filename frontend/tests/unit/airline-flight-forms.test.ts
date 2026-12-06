// Owner: Member 3. FLT-01, FLT-03, FLT-04, FLT-05, FLT-06: the pure logic of the flight forms and the admin airline list.
import { expect, test } from '@playwright/test';
import {
  ACTIVE_TABS,
  activeQuery,
  adminAirlinesHref,
  readActiveFilter,
  readAirlineSearch,
} from '../../components/airline/airline-admin-utils';
import {
  availableCabinClasses,
  buildCabinUpdate,
  buildFlightUpdate,
  cabinUsageLine,
  describeCancelResult,
  flightEditable,
  isFlightId,
  scheduleInitial,
  seatsInUse,
} from '../../components/airline/flight-form-utils';
import { addCabinSchema, cabinSchema, createFlightSchema, scheduleSchema } from '../../components/airline/flight-schemas';

const valid = {
  flightNumber: ' ms777 ',
  departureAirport: 'CAI',
  arrivalAirport: 'DXB',
  departureLocal: '2030-06-10T08:00',
  arrivalLocal: '2030-06-10T12:30',
};

test.describe('createFlightSchema (FLT-03)', () => {
  test('accepts a valid flight and upper-cases the flight number', () => {
    const result = createFlightSchema.safeParse(valid);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.flightNumber).toBe('MS777');
  });

  test('rejects the same airport twice, on the arrival field', () => {
    const result = createFlightSchema.safeParse({ ...valid, arrivalAirport: 'CAI' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(['arrivalAirport']);
  });

  test('rejects a bad flight number, a missing airport and a missing time', () => {
    expect(createFlightSchema.safeParse({ ...valid, flightNumber: 'M' }).success).toBe(false);
    expect(createFlightSchema.safeParse({ ...valid, flightNumber: 'MS-777' }).success).toBe(false);
    expect(createFlightSchema.safeParse({ ...valid, departureAirport: '' }).success).toBe(false);
    expect(createFlightSchema.safeParse({ ...valid, arrivalLocal: '' }).success).toBe(false);
  });
});

test.describe('scheduleSchema (FLT-05)', () => {
  test('has no flight number and still rejects equal airports', () => {
    const { departureAirport, arrivalAirport, departureLocal, arrivalLocal } = valid;
    const schedule = { departureAirport, arrivalAirport, departureLocal, arrivalLocal };
    expect(scheduleSchema.safeParse(schedule).success).toBe(true);
    expect(scheduleSchema.safeParse({ ...schedule, arrivalAirport: 'CAI' }).success).toBe(false);
  });
});

test.describe('cabin schemas (FLT-04, FLT-05)', () => {
  const cabin = { seatsTotal: '180', price: '250', freeBags: '1', maxBagKg: '23' };

  test('turns the text fields into numbers', () => {
    const result = cabinSchema.safeParse(cabin);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ seatsTotal: 180, price: 250, freeBags: 1, maxBagKg: 23 });
  });

  test('accepts 0 free bags and a price with 2 decimals', () => {
    expect(cabinSchema.safeParse({ ...cabin, freeBags: '0', price: '99.50' }).success).toBe(true);
  });

  test('rejects empty, zero, fractional and over-precise values', () => {
    expect(cabinSchema.safeParse({ ...cabin, seatsTotal: '' }).success).toBe(false);
    expect(cabinSchema.safeParse({ ...cabin, seatsTotal: '0' }).success).toBe(false);
    expect(cabinSchema.safeParse({ ...cabin, seatsTotal: '1.5' }).success).toBe(false);
    expect(cabinSchema.safeParse({ ...cabin, price: '0' }).success).toBe(false);
    expect(cabinSchema.safeParse({ ...cabin, price: '12.345' }).success).toBe(false);
    expect(cabinSchema.safeParse({ ...cabin, maxBagKg: '0' }).success).toBe(false);
  });

  test('needs a real cabin class to add a cabin', () => {
    expect(addCabinSchema.safeParse({ ...cabin, cabinClass: 'BUSINESS' }).success).toBe(true);
    expect(addCabinSchema.safeParse({ ...cabin, cabinClass: '' }).success).toBe(false);
    expect(addCabinSchema.safeParse({ ...cabin, cabinClass: 'LUXURY' }).success).toBe(false);
  });
});

test.describe('flight helpers', () => {
  test('recognises a flight id and an editable status', () => {
    expect(isFlightId('6720f1c2a1b2c3d4e5f60718')).toBe(true);
    expect(isFlightId('new')).toBe(false);
    expect(isFlightId('6720f1c2a1b2c3d4e5f6071')).toBe(false);
    expect(flightEditable('SCHEDULED')).toBe(true);
    expect(flightEditable('CANCELLED')).toBe(false);
    expect(flightEditable('DEPARTED')).toBe(false);
  });

  test('offers only the cabin classes the flight does not have', () => {
    expect(availableCabinClasses([])).toEqual(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST']);
    expect(availableCabinClasses(['ECONOMY', 'FIRST'])).toEqual(['PREMIUM_ECONOMY', 'BUSINESS']);
    expect(availableCabinClasses(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'])).toEqual([]);
  });

  test('counts booked and held seats from the seats remaining', () => {
    expect(seatsInUse({ seatsTotal: 180, seatsRemaining: 176 })).toBe(4);
    expect(seatsInUse({ seatsTotal: 10, seatsRemaining: 10 })).toBe(0);
    expect(seatsInUse({ seatsTotal: 10, seatsRemaining: 12 })).toBe(0);
    expect(cabinUsageLine({ cabinClass: 'PREMIUM_ECONOMY', seatsTotal: 20, seatsRemaining: 15 })).toBe(
      'Premium economy: 5 of 20 seats booked or on hold',
    );
  });

  test('reads the schedule form values from the flight details', () => {
    const flight = {
      departure: { airport: { code: 'CAI', name: 'Cairo', timezone: 'Africa/Cairo' }, at: '2030-06-10T05:00:00.000Z', local: '2030-06-10T08:00' },
      arrival: { airport: { code: 'DXB', name: 'Dubai', timezone: 'Asia/Dubai' }, at: '2030-06-10T08:30:00.000Z', local: '2030-06-10T12:30' },
    };
    expect(scheduleInitial(flight)).toEqual({
      departureAirport: 'CAI',
      arrivalAirport: 'DXB',
      departureLocal: '2030-06-10T08:00',
      arrivalLocal: '2030-06-10T12:30',
    });
  });
});

test.describe('update bodies send only what changed (FLT-05)', () => {
  const schedule = { departureAirport: 'CAI', arrivalAirport: 'DXB', departureLocal: '2030-06-10T08:00', arrivalLocal: '2030-06-10T12:30' };

  test('returns null when nothing changed', () => {
    expect(buildFlightUpdate(schedule, { ...schedule })).toBeNull();
  });

  test('sends only the changed times, so unchanged airports never hit AIRPORTS_LOCKED', () => {
    expect(buildFlightUpdate(schedule, { ...schedule, departureLocal: '2030-06-10T09:30' })).toEqual({ departureLocal: '2030-06-10T09:30' });
  });

  test('sends a changed airport', () => {
    expect(buildFlightUpdate(schedule, { ...schedule, arrivalAirport: 'JED' })).toEqual({ arrivalAirport: 'JED' });
  });

  test('does the same for cabins', () => {
    const cabin = { seatsTotal: 180, price: 250, freeBags: 1, maxBagKg: 23 };
    expect(buildCabinUpdate(cabin, { ...cabin })).toBeNull();
    expect(buildCabinUpdate(cabin, { ...cabin, price: 275, freeBags: 2 })).toEqual({ price: 275, freeBags: 2 });
  });
});

test.describe('describeCancelResult (FLT-06)', () => {
  test('says what happened to the bookings', () => {
    expect(describeCancelResult({ cancelledBookings: 2, expiredBookings: 1 })).toBe(
      'Flight cancelled: 2 confirmed bookings cancelled and refunded, 1 unpaid booking expired.',
    );
    expect(describeCancelResult({ cancelledBookings: 1, expiredBookings: 0 })).toBe(
      'Flight cancelled: 1 confirmed booking cancelled and refunded.',
    );
    expect(describeCancelResult({ cancelledBookings: 0, expiredBookings: 0 })).toBe('Flight cancelled. It had no bookings.');
  });
});

test.describe('admin airline list (FLT-01)', () => {
  test('reads the status filter from the URL', () => {
    expect(readActiveFilter('active')).toBe('active');
    expect(readActiveFilter(' INACTIVE ')).toBe('inactive');
    expect(readActiveFilter('all')).toBeUndefined();
    expect(readActiveFilter(undefined)).toBeUndefined();
  });

  test('maps the filter to the backend isActive value', () => {
    expect(activeQuery('active')).toBe('true');
    expect(activeQuery('inactive')).toBe('false');
    expect(activeQuery(undefined)).toBeUndefined();
    expect(ACTIVE_TABS.map((tab) => tab.label)).toEqual(['All', 'Active', 'Inactive']);
  });

  test('trims and limits the search, and keeps the filters in links', () => {
    expect(readAirlineSearch('  Egypt  ')).toBe('Egypt');
    expect(readAirlineSearch('   ')).toBeUndefined();
    expect(readAirlineSearch('x'.repeat(150))).toHaveLength(100);
    const href = adminAirlinesHref({ status: 'active', search: 'Egypt' });
    expect(href.startsWith('/admin/airlines')).toBe(true);
    expect(href).toContain('status=active');
    expect(href).toContain('search=Egypt');
  });
});
