// Owner: Member 6. HTL-16, HTL-18: pure logic of the hotel booking page (/hotels/[id]/book). No React, so it is
// unit-tested (tests/unit/hotel-bookings-form.test.ts). The rules MIRROR the backend's; the backend checks
// everything again inside the hold transaction.

export const MAX_CHILD_AGE = 17;

/** What Member 5's hotel page hands over (A-507): /hotels/{id}/book?checkIn&checkOut&guests&roomIds=a,b. */
export interface BookingRequest {
  checkIn: string;
  checkOut: string;
  guests: number;
  roomIds: string[];
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isRealDate(value: string): boolean {
  if (!YMD.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** The hand-over from the URL, or null when it is missing or malformed (the page then sends the user back). */
export function readBookingRequest(params: Record<string, string | string[] | undefined>): BookingRequest | null {
  const checkIn = first(params.checkIn) ?? '';
  const checkOut = first(params.checkOut) ?? '';
  if (!isRealDate(checkIn) || !isRealDate(checkOut) || checkOut <= checkIn) return null;
  const roomIds = [...new Set((first(params.roomIds) ?? '').split(',').map((id) => id.trim()).filter(Boolean))];
  if (roomIds.length === 0 || roomIds.some((id) => !OBJECT_ID.test(id))) return null;
  const guests = Number.parseInt(first(params.guests) ?? '', 10);
  return { checkIn, checkOut, roomIds, guests: Number.isInteger(guests) && guests > 0 ? guests : roomIds.length };
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}

/**
 * A starting guess for the adults in each room: the searched number of guests spread over the rooms, at least
 * one per room and never more than a room sleeps. The traveller changes it before holding.
 */
export function defaultAdults(maxOccupancies: number[], guests: number): number[] {
  const adults = maxOccupancies.map(() => 1);
  let left = Math.max(0, guests - adults.length);
  for (let i = 0; left > 0 && i < 100; i += 1) {
    const room = i % adults.length;
    if (adults[room] < maxOccupancies[room]) {
      adults[room] += 1;
      left -= 1;
    } else if (adults.every((n, r) => n >= maxOccupancies[r])) {
      break;
    }
  }
  return adults;
}

/** HTL-16 per room: at least one guest, no more than the room's maximum occupancy. */
export function roomGuestsError(adults: number, children: number, maxOccupancy: number): string | undefined {
  const total = adults + children;
  if (total < 1) return 'Each room needs at least one guest.';
  if (total > maxOccupancy) return `This room sleeps at most ${maxOccupancy}.`;
  return undefined;
}

/** HTL-16 per reservation: at least one adult across all rooms (a room may hold only children). */
export function reservationAdultsError(adultsPerRoom: number[]): string | undefined {
  return adultsPerRoom.reduce((sum, n) => sum + n, 0) < 1 ? 'A reservation needs at least one adult.' : undefined;
}

export interface RoomGuests {
  roomId: string;
  adults: number;
  children: { age: number }[];
}

/** The body of POST /api/hotel-bookings. The server decides prices and totals; the browser sends none. */
export function buildHoldBody(hotelId: string, request: Pick<BookingRequest, 'checkIn' | 'checkOut'>, rooms: RoomGuests[]) {
  return {
    hotelId,
    checkIn: request.checkIn,
    checkOut: request.checkOut,
    rooms: rooms.map((room) => ({ roomId: room.roomId, adults: room.adults, childrenAges: room.children.map((child) => child.age) })),
  };
}

/** Splits the picked room ids into the ones still free for the stay and the ones that are gone. */
export function matchPickedRooms<T extends { id: string }>(roomIds: string[], available: T[] | undefined): { rooms: T[]; missing: string[] } {
  const byId = new Map((available ?? []).map((room) => [room.id, room]));
  const rooms: T[] = [];
  const missing: string[] = [];
  for (const id of roomIds) {
    const room = byId.get(id);
    if (room) rooms.push(room);
    else missing.push(id);
  }
  return { rooms, missing };
}
