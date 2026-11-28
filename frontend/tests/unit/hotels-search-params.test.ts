// Owner: Member 5. HTL-11, HTL-12, HTL-15: the /hotels URL state, the links between the hotel pages, the form
// checks and the room picker's totals (components/hotels/search-params.ts). Pure logic, no browser.
import { expect, test } from '@playwright/test';
import {
  describeTiers,
  formValuesFrom,
  hasDestination,
  hotelBookingHref,
  hotelFilterQuery,
  hotelPageHref,
  hotelResultsHref,
  hotelSearchFormSchema,
  hotelSearchQuery,
  readHotelSearch,
  readStay,
  roomSelection,
  stateFromForm,
  stayFormSchema,
} from '../../components/hotels/search-params';

const TODAY = '2030-06-01';

test.describe('readHotelSearch', () => {
  test('reads a home-page URL (A-66) and fills the defaults', () => {
    const state = readHotelSearch({ cityId: 'cairo', checkIn: '2030-06-10', checkOut: '2030-06-13', guests: '2' });
    expect(state).toEqual({
      cityId: 'cairo',
      countryCode: undefined,
      checkIn: '2030-06-10',
      checkOut: '2030-06-13',
      guests: 2,
      rooms: 1,
      minPrice: undefined,
      maxPrice: undefined,
      minRating: undefined,
      sort: undefined,
      page: 1,
    });
  });

  test('drops malformed values instead of failing', () => {
    const state = readHotelSearch({
      checkIn: '2030-02-30',
      checkOut: 'tomorrow',
      guests: '0',
      rooms: '21',
      minPrice: '-5',
      maxPrice: 'abc',
      minRating: '6',
      sort: 'name',
      page: '1.5',
    });
    expect(state).toMatchObject({ checkIn: undefined, checkOut: undefined, guests: 2, rooms: 1, page: 1 });
    expect(state.minPrice).toBeUndefined();
    expect(state.maxPrice).toBeUndefined();
    expect(state.minRating).toBeUndefined();
    expect(state.sort).toBeUndefined();
  });

  test('keeps the filters, the sort and the page, and upper-cases the country', () => {
    const state = readHotelSearch({ countryCode: 'eg', minPrice: '50', maxPrice: '120.5', minRating: '4.5', sort: '-rating', page: ['3', '4'] });
    expect(state).toMatchObject({ countryCode: 'EG', minPrice: 50, maxPrice: 120.5, minRating: 4.5, sort: '-rating', page: 3 });
  });
});

test.describe('the backend query', () => {
  test('sends a city instead of a country when both are in the URL (ONE_LOCATION_ONLY)', () => {
    const query = hotelSearchQuery(readHotelSearch({ cityId: 'cairo', countryCode: 'EG', checkIn: '2030-06-10', checkOut: '2030-06-13' }));
    expect(query.cityId).toBe('cairo');
    expect(query.countryCode).toBeUndefined();
    expect(query.page).toBeUndefined();
  });

  test('the filters-only query leaves out the destination and the dates (ITN-25)', () => {
    const state = readHotelSearch({ cityId: 'cairo', checkIn: '2030-06-10', checkOut: '2030-06-13', guests: '3', rooms: '2', minRating: '4', page: '2' });
    expect(hotelFilterQuery(state)).toEqual({ guests: 3, rooms: 2, minPrice: undefined, maxPrice: undefined, minRating: 4, sort: undefined, page: 2 });
  });
});

test.describe('links', () => {
  test('results URLs leave out the defaults and keep extra parameters', () => {
    expect(hotelResultsHref('/hotels', { countryCode: 'EG', checkIn: '2030-06-10', checkOut: '2030-06-13', guests: 2, rooms: 1, sort: 'price', page: 1 })).toBe(
      '/hotels?countryCode=EG&checkIn=2030-06-10&checkOut=2030-06-13&guests=2',
    );
    expect(hotelResultsHref('/itineraries/x', { guests: 4, rooms: 2, minRating: 4, sort: '-rating', page: 2 }, { group: '2' })).toBe(
      '/itineraries/x?group=2&guests=4&rooms=2&minRating=4&sort=-rating&page=2',
    );
    expect(hotelResultsHref('/hotels', {})).toBe('/hotels');
  });

  test('the hotel page carries the stay, and the booking link carries the picked rooms (A-507)', () => {
    const stay = { checkIn: '2030-06-10', checkOut: '2030-06-13', guests: 3, rooms: 2 };
    expect(hotelPageHref('h1', stay)).toBe('/hotels/h1?checkIn=2030-06-10&checkOut=2030-06-13&guests=3&rooms=2');
    expect(hotelPageHref('h1', { checkIn: '2030-06-10' })).toBe('/hotels/h1');
    expect(hotelPageHref('h1')).toBe('/hotels/h1');
    expect(hotelBookingHref('h1', stay, ['r1', 'r2'])).toBe('/hotels/h1/book?checkIn=2030-06-10&checkOut=2030-06-13&guests=3&roomIds=r1%2Cr2');
  });

  test('a stay needs both dates with check-out after check-in', () => {
    expect(readStay({ checkIn: '2030-06-10', checkOut: '2030-06-13', guests: '2' })).toEqual({
      checkIn: '2030-06-10',
      checkOut: '2030-06-13',
      guests: 2,
      rooms: undefined,
    });
    expect(readStay({ checkIn: '2030-06-13', checkOut: '2030-06-13' })).toBeUndefined();
    expect(readStay({ checkIn: '2030-06-10' })).toBeUndefined();
  });
});

test.describe('the search form', () => {
  const values = (overrides: Record<string, unknown> = {}) => ({
    ...formValuesFrom(readHotelSearch({})),
    countryCode: 'EG',
    checkIn: '2030-06-10',
    checkOut: '2030-06-13',
    ...overrides,
  });
  const issues = (result: ReturnType<ReturnType<typeof hotelSearchFormSchema>['safeParse']>) =>
    result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));

  test('accepts a valid search and turns it into page-1 URL state', () => {
    const result = hotelSearchFormSchema(TODAY).safeParse(values({ cityId: 'cairo', countryCode: 'EG', minPrice: ' 40 ', minRating: '4' }));
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(stateFromForm(result.data)).toMatchObject({ cityId: 'cairo', minPrice: 40, maxPrice: undefined, minRating: 4, sort: 'price', page: 1 });
  });

  test('mirrors the backend rules: dates, rooms <= guests, min <= max', () => {
    const schema = hotelSearchFormSchema(TODAY);
    expect(issues(schema.safeParse(values({ checkIn: '2030-05-31' })))).toMatchObject({ checkIn: "The check-in date can't be in the past" });
    expect(issues(schema.safeParse(values({ checkOut: '2030-06-10' })))).toMatchObject({ checkOut: 'Check-out must be after check-in' });
    expect(issues(schema.safeParse(values({ checkIn: '' })))).toMatchObject({ checkIn: 'Choose a check-in date' });
    expect(issues(schema.safeParse(values({ guests: 1, rooms: 2 })))).toMatchObject({ rooms: 'Every room needs at least one guest' });
    expect(issues(schema.safeParse(values({ rooms: 21, guests: 30 })))).toMatchObject({ rooms: 'At most 20' });
    expect(issues(schema.safeParse(values({ minPrice: '200', maxPrice: '100' })))).toMatchObject({ maxPrice: 'The maximum must be at least the minimum' });
    expect(issues(schema.safeParse(values({ minPrice: '-1' })))).toMatchObject({ minPrice: 'Enter an amount of 0 or more' });
    expect(issues(schema.safeParse(values({ guests: Number.NaN })))).toMatchObject({ guests: 'Enter a number' });
  });

  test('a destination is required (HTL-11 searches by city or country); a city alone is enough', () => {
    const schema = hotelSearchFormSchema(TODAY);
    expect(issues(schema.safeParse(values({ countryCode: '', cityId: '' })))).toEqual({ countryCode: 'Choose a country' });
    expect(schema.safeParse(values({ countryCode: '', cityId: 'cairo' })).success).toBe(true);
    expect(hasDestination(readHotelSearch({ checkIn: '2030-06-10', checkOut: '2030-06-13' }))).toBe(false);
    expect(hasDestination(readHotelSearch({ countryCode: 'eg' }))).toBe(true);
  });

  test('the filters-only variant asks for neither a destination nor dates', () => {
    expect(hotelSearchFormSchema(TODAY, false).safeParse(values({ countryCode: '', checkIn: '', checkOut: '' })).success).toBe(true);
  });

  test('the stay form checks the dates too', () => {
    expect(stayFormSchema(TODAY).safeParse({ checkIn: '2030-06-10', checkOut: '2030-06-11', guests: 1 }).success).toBe(true);
    expect(stayFormSchema(TODAY).safeParse({ checkIn: '2030-05-01', checkOut: '2030-05-03', guests: 1 }).success).toBe(false);
  });
});

test.describe('room picker and policies', () => {
  const rooms = [
    { id: 'a', maxOccupancy: 2, totalPrice: 0.1 },
    { id: 'b', maxOccupancy: 3, totalPrice: 0.2 },
    { id: 'c', maxOccupancy: 1, totalPrice: 99 },
  ];

  test('adds up the picked rooms without floating-point noise', () => {
    expect(roomSelection(rooms, new Set(['a', 'b']))).toEqual({ count: 2, sleeps: 5, total: 0.3 });
    expect(roomSelection(rooms, new Set())).toEqual({ count: 0, sleeps: 0, total: 0 });
  });

  test('describes the cancellation tiers, most generous first', () => {
    expect(describeTiers([
      { daysBefore: 7, refundPercent: 50 },
      { daysBefore: 30, refundPercent: 100 },
    ])).toEqual([
      '30 days or more before check-in: 100% refund',
      '7 days or more before check-in: 50% refund',
      'Less than 7 days before check-in: no refund',
    ]);
    expect(describeTiers([{ daysBefore: 0, refundPercent: 20 }])).toEqual(['Up to check-in day: 20% refund']);
    expect(describeTiers([])).toEqual(['No refund if you cancel.']);
  });
});
