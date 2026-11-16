// Owner: Member 5. How rooms and hotels are shown in API responses.
// Stay and range dates are calendar dates (A-02): stored as UTC midnight, returned as "YYYY-MM-DD".
import { Types } from 'mongoose';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType, Role } from '../common/enums';
import type { Room } from './schemas/room.schema';

export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toRoomView(room: Room & { _id: Types.ObjectId }) {
  return {
    _id: String(room._id),
    hotelId: String(room.hotelId),
    name: room.name,
    type: room.type,
    beds: room.beds,
    maxOccupancy: room.maxOccupancy,
    pricePerNight: room.pricePerNight,
    availabilityRanges: [...(room.availabilityRanges ?? [])]
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())
      .map((r) => ({ _id: String(r._id), startDate: toDateOnly(r.startDate), endDate: toDateOnly(r.endDate) })),
    isActive: room.isActive,
  };
}

/** Admins and the hotel's own moderator also see the hotel when it is deactivated, and its inactive rooms. */
export function canManageHotel(user: AuthUser | undefined, hotelId: string): boolean {
  if (!user) return false;
  if (user.role === Role.ADMIN) return true;
  return (
    user.role === Role.HOTEL_MODERATOR &&
    user.moderatorAssignment?.providerType === ProviderType.HOTEL &&
    user.moderatorAssignment.providerId === hotelId
  );
}
