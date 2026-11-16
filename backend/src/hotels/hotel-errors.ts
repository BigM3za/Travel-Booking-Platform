// Owner: Member 5. Errors and query pieces shared by the hotel services.
import { NotFoundException } from '@nestjs/common';
import { RoomNightKind } from '../common/enums';

export function hotelNotFound(): NotFoundException {
  return new NotFoundException({ code: 'HOTEL_NOT_FOUND', message: 'Hotel not found' });
}

export function roomNotFound(): NotFoundException {
  return new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Room not found in this hotel' });
}

/** A night is taken by a reservation when it is BOOKED, or HELD and not expired yet (contract §1). */
export function activeClaimFilter(now: Date) {
  return {
    $or: [{ kind: RoomNightKind.BOOKED }, { kind: RoomNightKind.HELD, expiresAt: { $gt: now } }],
  };
}

export function isDuplicateKey(error: unknown): boolean {
  return (error as { code?: unknown })?.code === 11000;
}
