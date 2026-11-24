// GEN-15: the home page's search forms check what the backend checks and open the results with the
// backend's own query names (A-66).
import { expect, test } from '@playwright/test';
import { flightSearchHref, flightSearchSchema, hotelSearchHref, hotelSearchSchema } from '../../lib/search';

const TODAY = '2030-06-01';

const flight = {
  tripType: 'ONE_WAY' as const,
  from: 'CAI',
  to: 'DXB',
  departureDate: '2030-06-10',
  returnDate: '',
  adults: 1,
  children: 0,
  infants: 0,
  cabinClass: '' as const,
};

function flightErrors(values: Record<string, unknown>) {
  const result = flightSearchSchema(TODAY).safeParse({ ...flight, ...values });
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

test('a valid one-way search opens /flights with the backend query names', () => {
  const values = flightSearchSchema(TODAY).parse(flight);
  expect(flightSearchHref(values)).toBe('/flights?from=CAI&to=DXB&departureDate=2030-06-10&adults=1');
});

test('a round trip with a party and a cabin keeps every value', () => {
  const values = flightSearchSchema(TODAY).parse({
    ...flight,
    tripType: 'ROUND_TRIP',
    returnDate: '2030-06-10', // same day is allowed by the backend
    adults: 2,
    children: 1,
    infants: 1,
    cabinClass: 'BUSINESS',
  });
  expect(flightSearchHref(values)).toBe(
    '/flights?from=CAI&to=DXB&departureDate=2030-06-10&returnDate=2030-06-10&adults=2&children=1&infants=1&cabinClass=BUSINESS',
  );
});

test('a one-way search never sends a leftover return date', () => {
  const values = flightSearchSchema(TODAY).parse({ ...flight, returnDate: '2030-06-20' });
  expect(flightSearchHref(values)).not.toContain('returnDate');
});

test('flight checks mirror the backend rules', () => {
  expect(flightErrors({ to: 'CAI' })).toHaveProperty('to');
  expect(flightErrors({ from: '' })).toHaveProperty('from');
  expect(flightErrors({ departureDate: '2030-05-31' })).toHaveProperty('departureDate');
  expect(flightErrors({ departureDate: '2030-02-30' })).toHaveProperty('departureDate');
  expect(flightErrors({ tripType: 'ROUND_TRIP' })).toHaveProperty('returnDate');
  expect(flightErrors({ tripType: 'ROUND_TRIP', returnDate: '2030-06-09' })).toHaveProperty('returnDate');
  expect(flightErrors({ adults: 0 })).toHaveProperty('adults');
  expect(flightErrors({ adults: Number.NaN })).toHaveProperty('adults');
  expect(flightErrors({ adults: 1.5 })).toHaveProperty('adults');
  expect(flightErrors({ adults: 1, infants: 2 })).toHaveProperty('infants');
  expect(flightErrors({ adults: 2, infants: 2 })).toEqual({});
  expect(flightErrors({ departureDate: TODAY })).toEqual({});
});

const hotel = { countryCode: 'EG', cityId: '', checkIn: '2030-06-10', checkOut: '2030-06-13', guests: 2, rooms: 1 };

function hotelErrors(values: Record<string, unknown>) {
  const result = hotelSearchSchema(TODAY).safeParse({ ...hotel, ...values });
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

test('hotel search sends the city when chosen, else the country, never both', () => {
  expect(hotelSearchHref(hotelSearchSchema(TODAY).parse(hotel))).toBe(
    '/hotels?countryCode=EG&checkIn=2030-06-10&checkOut=2030-06-13&guests=2&rooms=1',
  );
  expect(hotelSearchHref(hotelSearchSchema(TODAY).parse({ ...hotel, cityId: 'cairo' }))).toBe(
    '/hotels?cityId=cairo&checkIn=2030-06-10&checkOut=2030-06-13&guests=2&rooms=1',
  );
  // No destination: search everywhere (the backend allows it).
  expect(hotelSearchHref(hotelSearchSchema(TODAY).parse({ ...hotel, countryCode: '' }))).toBe(
    '/hotels?checkIn=2030-06-10&checkOut=2030-06-13&guests=2&rooms=1',
  );
});

test('hotel checks mirror the backend rules', () => {
  expect(hotelErrors({ checkIn: '2030-05-31' })).toHaveProperty('checkIn');
  expect(hotelErrors({ checkOut: '2030-06-10' })).toHaveProperty('checkOut');
  expect(hotelErrors({ checkOut: '' })).toHaveProperty('checkOut');
  expect(hotelErrors({ guests: 0 })).toHaveProperty('guests');
  expect(hotelErrors({ guests: 1, rooms: 2 })).toHaveProperty('rooms');
  expect(hotelErrors({})).toEqual({});
});
