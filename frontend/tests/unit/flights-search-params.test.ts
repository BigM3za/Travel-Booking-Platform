// Owner: Member 3. Unit tests for the /flights URL state, links and form rules (FLT-11, FLT-12, FLT-15).
import { expect, test } from '@playwright/test';
import { baggageText, cabinLabel, describeRefundTiers, formatMinutes, partyText } from '../../components/flights/flight-utils';
import {
  clearOutboundHref,
  flightBookingHref,
  flightResultsHref,
  flightSearchFormSchema,
  flightSearchQuery,
  formValuesFrom,
  hasRoute,
  isRoundTrip,
  readFlightSearch,
  selectOutboundHref,
  stateFromForm,
} from '../../components/flights/search-params';

const ID = '6720f1c2a1b2c3d4e5f60718';

test('reads a search from the URL, with defaults', () => {
  const state = readFlightSearch({ from: 'cai', to: 'DXB', departureDate: '2030-06-10' });
  expect(state).toMatchObject({ from: 'CAI', to: 'DXB', departureDate: '2030-06-10', adults: 1, children: 0, infants: 0, page: 1 });
  expect(hasRoute(state)).toBe(true);
  expect(isRoundTrip(state)).toBe(false);
});

test('drops malformed values instead of breaking the page', () => {
  const state = readFlightSearch({
    from: 'CAIRO',
    to: '12',
    departureDate: 'tomorrow',
    adults: '0',
    children: '-1',
    infants: 'x',
    cabinClass: 'LUXURY',
    minPrice: 'abc',
    sort: 'passwordHash',
    page: '0',
    outboundId: 'nope',
  });
  expect(state).toMatchObject({ adults: 1, children: 0, infants: 0, page: 1 });
  expect(state.from).toBeUndefined();
  expect(state.to).toBeUndefined();
  expect(state.departureDate).toBeUndefined();
  expect(state.cabinClass).toBeUndefined();
  expect(state.minPrice).toBeUndefined();
  expect(state.sort).toBeUndefined();
  expect(state.outboundId).toBeUndefined();
  expect(hasRoute(state)).toBe(false);
});

test('a round trip is a search with a return date', () => {
  const state = readFlightSearch({ from: 'CAI', to: 'DXB', departureDate: '2030-06-10', returnDate: '2030-06-17' });
  expect(isRoundTrip(state)).toBe(true);
});

test("the backend query always names the sort and sends page only after page 1", () => {
  const state = readFlightSearch({ from: 'CAI', to: 'DXB', departureDate: '2030-06-10', adults: '2', page: '3' });
  expect(flightSearchQuery(state)).toMatchObject({ from: 'CAI', to: 'DXB', adults: 2, children: 0, infants: 0, sort: 'price', page: 3 });
  expect(flightSearchQuery({ ...state, page: 1 }).page).toBeUndefined();
});

test('builds a results URL without defaults or empty values', () => {
  const state = readFlightSearch({ from: 'CAI', to: 'DXB', departureDate: '2030-06-10' });
  expect(flightResultsHref('/flights', state)).toBe('/flights?from=CAI&to=DXB&departureDate=2030-06-10');
  const full = readFlightSearch({
    from: 'CAI', to: 'DXB', departureDate: '2030-06-10', returnDate: '2030-06-17', adults: '2', children: '1',
    infants: '1', cabinClass: 'BUSINESS', minPrice: '100', maxPrice: '900', sort: '-price', page: '2',
  });
  expect(flightResultsHref('/flights', full)).toBe(
    '/flights?from=CAI&to=DXB&departureDate=2030-06-10&returnDate=2030-06-17&adults=2&children=1&infants=1&cabinClass=BUSINESS&minPrice=100&maxPrice=900&sort=-price&page=2',
  );
  expect(flightResultsHref('/itineraries/1/edit', { adults: 2 }, { group: '2' })).toBe('/itineraries/1/edit?group=2&adults=2');
});

test('round trip: picking an outbound flight starts the return list at page 1, and can be undone', () => {
  const state = readFlightSearch({ from: 'CAI', to: 'DXB', departureDate: '2030-06-10', returnDate: '2030-06-17', page: '3' });
  const picked = selectOutboundHref('/flights', state, ID, 'ECONOMY');
  expect(picked).toBe(`/flights?from=CAI&to=DXB&departureDate=2030-06-10&returnDate=2030-06-17&outboundId=${ID}&outboundCabin=ECONOMY`);
  const back = readFlightSearch(Object.fromEntries(new URL(picked, 'http://x').searchParams));
  expect(back).toMatchObject({ outboundId: ID, outboundCabin: 'ECONOMY', page: 1 });
  expect(clearOutboundHref('/flights', back)).toBe('/flights?from=CAI&to=DXB&departureDate=2030-06-10&returnDate=2030-06-17');
});

test("links to Member 4's booking page: the outbound cabin by class, the return flight and cabin by id", () => {
  const party = { adults: 2, children: 1, infants: 0 };
  expect(flightBookingHref(ID, party, { cabinClass: 'ECONOMY' })).toBe(`/flights/${ID}/book?cabinClass=ECONOMY&adults=2&children=1&infants=0`);
  expect(flightBookingHref(ID, party, { cabinClass: 'ECONOMY', returnFlightId: 'r1', returnCabinId: 'c9' })).toBe(
    `/flights/${ID}/book?cabinClass=ECONOMY&adults=2&children=1&infants=0&returnFlightId=r1&returnCabinId=c9`,
  );
  // A return flight without its cabin is never sent half-way (the booking page refuses it).
  expect(flightBookingHref(ID, party, { cabinClass: 'ECONOMY', returnFlightId: 'r1' })).not.toContain('returnFlightId');
});

const valid = () =>
  formValuesFrom(readFlightSearch({ from: 'CAI', to: 'DXB', departureDate: '2030-06-10', returnDate: '2030-06-17' }));
const problems = (values: ReturnType<typeof valid>, withRoute = true) => {
  const result = flightSearchFormSchema('2030-06-01', withRoute).safeParse(values);
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
};

test('the form accepts a good round trip', () => {
  expect(problems(valid())).toEqual([]);
});

test('the form refuses what the backend refuses, next to the right field', () => {
  expect(problems({ ...valid(), from: '' })).toEqual(['from: Choose a departure airport']);
  expect(problems({ ...valid(), to: 'CAI' })).toEqual(['to: Choose a different arrival airport']);
  expect(problems({ ...valid(), departureDate: '2030-05-31', returnDate: '2030-06-17' })).toEqual([
    "departureDate: The departure date can't be in the past",
  ]);
  expect(problems({ ...valid(), returnDate: '2030-06-09' })).toEqual(["returnDate: The return can't be before the departure"]);
  expect(problems({ ...valid(), returnDate: '' })).toEqual(['returnDate: Choose a return date']);
  expect(problems({ ...valid(), adults: 1, infants: 2 })[0]).toContain('infants:');
  expect(problems({ ...valid(), minPrice: '500', maxPrice: '100' })).toEqual(['maxPrice: The maximum must be at least the minimum']);
});

test('a one-way trip needs no return date, and the filters variant needs no route', () => {
  expect(problems({ ...valid(), tripType: 'ONE_WAY', returnDate: '' })).toEqual([]);
  expect(problems({ ...valid(), from: '', to: '', departureDate: '' }, false)).toEqual([]);
});

test('the form state becomes URL state: a one-way trip drops the return date, a new search starts at page 1', () => {
  const state = stateFromForm({ ...valid(), tripType: 'ONE_WAY', minPrice: '', cabinClass: 'FIRST' });
  expect(state).toMatchObject({ from: 'CAI', to: 'DXB', cabinClass: 'FIRST', page: 1, sort: 'price' });
  expect(state.returnDate).toBeUndefined();
  expect(state.minPrice).toBeUndefined();
  expect(state.outboundId).toBeUndefined();
});

test('formats cabins, durations, passengers, baggage and refund tiers', () => {
  expect(cabinLabel('PREMIUM_ECONOMY')).toBe('Premium economy');
  expect(formatMinutes(245)).toBe('4h 5m');
  expect(formatMinutes(60)).toBe('1h');
  expect(formatMinutes(45)).toBe('45m');
  expect(partyText({ adults: 2, children: 1, infants: 1 })).toBe('2 adults · 1 child · 1 infant');
  expect(partyText({ adults: 1, children: 0, infants: 0 })).toBe('1 adult');
  expect(baggageText({ freeBags: 0, maxBagKg: 23 })).toBe('No free bags');
  expect(baggageText({ freeBags: 1, maxBagKg: 23 })).toBe('1 free bag, up to 23 kg each');
  expect(describeRefundTiers([])).toEqual(['No refund if you cancel.']);
  expect(describeRefundTiers([{ daysBefore: 3, refundPercent: 25 }, { daysBefore: 7, refundPercent: 50 }])).toEqual([
    '7 days or more before departure: 50% refund',
    '3 days or more before departure: 25% refund',
    'Less than 3 days before departure: no refund',
  ]);
});
