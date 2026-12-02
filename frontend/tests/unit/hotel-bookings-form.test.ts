// Owner: Member 6. HTL-16, HTL-18: the hotel booking page's pure logic.
import { expect, test } from '@playwright/test';
import {
  buildHoldBody,
  defaultAdults,
  matchPickedRooms,
  nightsBetween,
  readBookingRequest,
  reservationAdultsError,
  roomGuestsError,
} from '../../components/hotel-bookings/booking-form-utils';

const A = '665f1c2a8b7e4f0012345678';
const B = '665f1c2a8b7e4f0012345679';

test("reads Member 5's hand-over from the URL and refuses a broken one", () => {
  expect(readBookingRequest({ checkIn: '2030-01-01', checkOut: '2030-01-03', guests: '3', roomIds: `${A},${B}` })).toEqual({
    checkIn: '2030-01-01',
    checkOut: '2030-01-03',
    guests: 3,
    roomIds: [A, B],
  });
  // Duplicates are dropped; a missing guest count defaults to one per room.
  expect(readBookingRequest({ checkIn: '2030-01-01', checkOut: '2030-01-02', roomIds: `${A},${A}` })).toMatchObject({ roomIds: [A], guests: 1 });
  expect(readBookingRequest({ checkIn: '2030-01-03', checkOut: '2030-01-01', roomIds: A })).toBeNull(); // check-out before check-in
  expect(readBookingRequest({ checkIn: '2030-02-30', checkOut: '2030-03-02', roomIds: A })).toBeNull(); // not a real date
  expect(readBookingRequest({ checkIn: '2030-01-01', checkOut: '2030-01-02', roomIds: 'abc' })).toBeNull();
  expect(readBookingRequest({ checkIn: '2030-01-01', checkOut: '2030-01-02' })).toBeNull();
});

test('counts the nights of a stay', () => {
  expect(nightsBetween('2030-01-01', '2030-01-04')).toBe(3);
  expect(nightsBetween('2030-03-30', '2030-04-01')).toBe(2);
});

test('spreads the searched guests over the rooms without overfilling one', () => {
  expect(defaultAdults([2, 2], 3)).toEqual([2, 1]);
  expect(defaultAdults([2, 4], 5)).toEqual([2, 3]);
  expect(defaultAdults([1, 1], 1)).toEqual([1, 1]); // at least one per room
  expect(defaultAdults([2], 9)).toEqual([2]); // never above the room's maximum
});

test('mirrors the backend occupancy rules (HTL-16)', () => {
  expect(roomGuestsError(2, 0, 2)).toBeUndefined();
  expect(roomGuestsError(0, 1, 2)).toBeUndefined(); // a children-only room is fine...
  expect(reservationAdultsError([0, 2])).toBeUndefined(); // ...when another room has an adult
  expect(reservationAdultsError([0, 0])).toBe('A reservation needs at least one adult.');
  expect(roomGuestsError(0, 0, 2)).toBe('Each room needs at least one guest.');
  expect(roomGuestsError(2, 1, 2)).toBe('This room sleeps at most 2.');
});

test('sends only rooms, guests and dates: the server sets every price', () => {
  const body = buildHoldBody('h1', { checkIn: '2030-01-01', checkOut: '2030-01-03' }, [
    { roomId: A, adults: 2, children: [{ age: 4 }, { age: 9 }] },
    { roomId: B, adults: 1, children: [] },
  ]);
  expect(body).toEqual({
    hotelId: 'h1',
    checkIn: '2030-01-01',
    checkOut: '2030-01-03',
    rooms: [
      { roomId: A, adults: 2, childrenAges: [4, 9] },
      { roomId: B, adults: 1, childrenAges: [] },
    ],
  });
  expect(JSON.stringify(body)).not.toMatch(/price|total/i);
});

test('keeps the picked rooms that are still free and reports the rest', () => {
  expect(matchPickedRooms([A, B], [{ id: B, name: 'b' }])).toEqual({ rooms: [{ id: B, name: 'b' }], missing: [A] });
  expect(matchPickedRooms([A], undefined)).toEqual({ rooms: [], missing: [A] });
});
