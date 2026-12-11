// Owner: Member 5. The hotel moderator dashboard's checks and status-view helpers (components/hotels/manage/
// manage-utils.ts): they mirror the backend DTOs (HTL-01, HTL-03 to HTL-06, HTL-08 to HTL-10). Pure logic, no browser.
import { expect, test } from '@playwright/test';
import {
  blockSchema,
  countStatuses,
  groupBlocks,
  hotelPoliciesSchema,
  hotelProfileSchema,
  nightLabel,
  nightsBetween,
  parseAmenities,
  rangeSchema,
  readStatusWindow,
  roomCreateSchema,
  roomEditSchema,
  shiftWindow,
  statusWindowHref,
} from '../../components/hotels/manage/manage-utils';
import type { NightStatus } from '../../components/hotels/types';

const issues = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  result.success ? {} : Object.fromEntries(result.error!.issues.map((i) => [i.path.join('.'), i.message]));

test.describe('hotel profile (HTL-01)', () => {
  const valid = {
    name: ' Nile Garden ',
    address: '12 River Walk',
    countryCode: 'EG',
    cityId: 'cairo',
    description: '',
    starClass: '4',
    amenities: 'Pool, Free Wi-Fi\n\npool\n Spa ',
  };

  test('trims, converts the stars and splits the amenities (one per line or comma, no repeats)', () => {
    expect(hotelProfileSchema.parse(valid)).toEqual({
      name: 'Nile Garden',
      address: '12 River Walk',
      countryCode: 'EG',
      cityId: 'cairo',
      description: '',
      starClass: 4,
      amenities: ['Pool', 'Free Wi-Fi', 'Spa'],
    });
    expect(parseAmenities('')).toEqual([]);
  });

  test('mirrors CreateHotelDto limits', () => {
    expect(issues(hotelProfileSchema.safeParse({ ...valid, name: ' ', cityId: '' }))).toEqual({
      name: 'Enter the hotel name',
      cityId: 'Choose a city',
    });
    expect(issues(hotelProfileSchema.safeParse({ ...valid, starClass: '6' }))).toEqual({ starClass: 'Choose 1 to 5 stars' });
    expect(issues(hotelProfileSchema.safeParse({ ...valid, amenities: 'x'.repeat(61) }))).toEqual({
      'amenities.0': 'Each amenity can be at most 60 characters',
    });
    const many = Array.from({ length: 51 }, (_, i) => `A${i}`).join('\n');
    expect(issues(hotelProfileSchema.safeParse({ ...valid, amenities: many }))).toEqual({ amenities: 'At most 50 amenities' });
  });
});

test.describe('policies (HTL-09, HTL-10)', () => {
  test('times are HH:mm and tiers become numbers', () => {
    expect(
      hotelPoliciesSchema.parse({
        checkInTime: '14:00',
        checkOutTime: '12:00',
        cancellationTiers: [{ daysBefore: '7', refundPercent: '50' }],
      }),
    ).toEqual({ checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [{ daysBefore: 7, refundPercent: 50 }] });
    expect(issues(hotelPoliciesSchema.safeParse({ checkInTime: '25:00', checkOutTime: '9:00', cancellationTiers: [] }))).toEqual({
      checkInTime: 'Enter a time such as 14:00',
      checkOutTime: 'Enter a time such as 12:00',
    });
  });

  test('each days-before threshold once, whole days, refund 0-100', () => {
    const result = hotelPoliciesSchema.safeParse({
      checkInTime: '14:00',
      checkOutTime: '12:00',
      cancellationTiers: [
        { daysBefore: '7', refundPercent: '50' },
        { daysBefore: '7', refundPercent: '20' },
        { daysBefore: '1.5', refundPercent: '101' },
      ],
    });
    expect(issues(result)).toEqual({
      'cancellationTiers.1.daysBefore': 'Each number of days can be used only once',
      'cancellationTiers.2.daysBefore': 'Enter a whole number of days, 0 or more',
      'cancellationTiers.2.refundPercent': 'At most 100',
    });
  });
});

test.describe('rooms (HTL-03, HTL-05)', () => {
  test('a room needs a name, a type, beds and guests >= 1 and a price > 0 with 2 decimals at most', () => {
    expect(roomCreateSchema.parse({ name: ' 101 ', type: 'Double', beds: '1', maxOccupancy: '2', pricePerNight: '89.50' })).toEqual({
      name: '101',
      type: 'Double',
      beds: 1,
      maxOccupancy: 2,
      pricePerNight: 89.5,
    });
    expect(issues(roomCreateSchema.safeParse({ name: '', type: '', beds: '0', maxOccupancy: '', pricePerNight: '0' }))).toEqual({
      name: 'Enter the room number or name',
      type: 'Enter the room type, e.g. Double',
      beds: 'At least 1',
      maxOccupancy: 'Enter a whole number of guests, 1 or more',
      pricePerNight: 'The price must be more than 0',
    });
    expect(issues(roomEditSchema.safeParse({ beds: '2', maxOccupancy: '3', pricePerNight: '9.999' }))).toEqual({
      pricePerNight: 'Enter a price with at most 2 decimals, e.g. 90 or 89.50',
    });
  });
});

test.describe('ranges and blocks (HTL-04, HTL-06)', () => {
  test('the end must be after the start; blocks start today or later and last at most 366 nights', () => {
    expect(rangeSchema.safeParse({ startDate: '2030-06-01', endDate: '2030-07-01' }).success).toBe(true);
    expect(issues(rangeSchema.safeParse({ startDate: '2030-06-01', endDate: '2030-06-01' }))).toEqual({
      endDate: 'The end must be after the start',
    });
    const block = blockSchema('2030-06-01');
    expect(issues(block.safeParse({ startDate: '2030-05-31', endDate: '2030-06-02' }))).toEqual({
      startDate: "A block can't start in the past",
    });
    expect(issues(block.safeParse({ startDate: '2030-06-01', endDate: '2031-06-03' }))).toEqual({
      endDate: 'A block can cover at most 366 nights',
    });
    expect(nightsBetween('2030-06-10', '2030-06-13')).toBe(3);
  });
});

test.describe('status view (HTL-08)', () => {
  const TODAY = '2030-06-01';

  test('reads the window from the URL: defaults to 14 nights from today, at most 62', () => {
    expect(readStatusWindow({}, TODAY)).toEqual({ from: '2030-06-01', to: '2030-06-15', roomId: undefined });
    expect(readStatusWindow({ from: '2030-07-01', to: '2030-06-01' }, TODAY)).toEqual({
      from: '2030-07-01',
      to: '2030-07-15',
      roomId: undefined,
    });
    expect(readStatusWindow({ from: '2030-06-01', to: '2030-12-01', roomId: 'abc' }, TODAY)).toEqual({
      from: '2030-06-01',
      to: '2030-08-02',
      roomId: undefined,
    });
    const room = '6720f1c2a1b2c3d4e5f60718';
    expect(readStatusWindow({ roomId: room }, TODAY).roomId).toBe(room);
  });

  test('moves the window by its own length and builds the link', () => {
    const window = { from: '2030-06-01', to: '2030-06-08' };
    expect(shiftWindow(window, 1)).toEqual({ from: '2030-06-08', to: '2030-06-15' });
    expect(shiftWindow(window, -1)).toEqual({ from: '2030-05-25', to: '2030-06-01' });
    expect(statusWindowHref('/hotel/availability', { ...window, roomId: 'r1' })).toBe(
      '/hotel/availability?from=2030-06-01&to=2030-06-08&roomId=r1',
    );
  });

  test('groups blocked nights into blocks, counts statuses and labels nights', () => {
    const nights: NightStatus[] = [
      { date: '2030-06-01', status: 'BLOCKED', reason: 'BLOCKED_RANGE', blockId: 'b1' },
      { date: '2030-06-02', status: 'BLOCKED', reason: 'BLOCKED_RANGE', blockId: 'b1' },
      { date: '2030-06-03', status: 'BOOKED', reference: 'HB-7K2M9Q', bookingStatus: 'CONFIRMED' },
      { date: '2030-06-04', status: 'BLOCKED', reason: 'BLOCKED_RANGE', blockId: 'b2' },
      { date: '2030-06-05', status: 'BLOCKED', reason: 'NOT_OPEN' },
      { date: '2030-06-06', status: 'AVAILABLE' },
    ];
    expect(groupBlocks(nights)).toEqual([
      { blockId: 'b1', startDate: '2030-06-01', endDate: '2030-06-03', nights: 2 },
      { blockId: 'b2', startDate: '2030-06-04', endDate: '2030-06-05', nights: 1 },
    ]);
    expect(countStatuses(nights)).toEqual({ AVAILABLE: 1, BOOKED: 1, BLOCKED: 4 });
    expect(nights.map(nightLabel)).toEqual([
      'Blocked',
      'Blocked',
      'Booked: HB-7K2M9Q',
      'Blocked',
      'Not open for booking',
      'Available',
    ]);
    expect(nightLabel({ date: '2030-06-07', status: 'BOOKED', bookingStatus: 'PENDING_PAYMENT' })).toBe('Booked (awaiting payment)');
  });
});
