// Owner: Member 5. The shared availability function (docs/contracts/room-availability.md §2, A-24, A-45).
// Used by hotel search (HTL-11), available rooms (HTL-15, HTL-02) and itinerary hotels (ITN-25), and exported for
// Member 6. It is a READ for display and pre-checks; the concurrency guard is the unique index on room_nights.
//
// A room is free for a stay [checkIn, checkOut) when:
//   1. the room and its hotel are active (A-19, HTL-06),
//   2. one availability range covers every night (ranges are merged when they touch, A-502),
//   3. no night has a BOOKED or BLOCKED claim, or a HELD claim that hasn't expired.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { RoomNightKind } from '../common/enums';
import { Hotel } from './schemas/hotel.schema';
import { RoomNight } from './schemas/room-night.schema';
import { Room } from './schemas/room.schema';
import { coveredBy } from './stay-dates';

export type FreeRoom = Room & { _id: Types.ObjectId };

export interface AvailabilityOptions {
  session?: ClientSession;
  /** Holds that expire at or before this moment count as free. Default: now. */
  now?: Date;
}

@Injectable()
export class AvailabilityService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
  ) {}

  /** Contract §2: the free rooms of one hotel for [checkIn, checkOut). Empty if the hotel is missing or inactive. */
  async findFreeRooms(
    hotelId: Types.ObjectId | string,
    checkIn: Date,
    checkOut: Date,
    opts: AvailabilityOptions = {},
  ): Promise<FreeRoom[]> {
    const id = new Types.ObjectId(String(hotelId));
    const active = await this.hotels.exists({ _id: id, isActive: true }).session(opts.session ?? null);
    if (!active) return [];
    return (await this.freeRoomsByHotel([id], checkIn, checkOut, opts)).get(String(id)) ?? [];
  }

  /**
   * The same rule for many hotels at once, with one query per collection (used by search). The caller has already
   * kept only active hotels. Returns hotelId -> free rooms; hotels with none are missing from the map.
   */
  async freeRoomsByHotel(
    hotelIds: Types.ObjectId[],
    checkIn: Date,
    checkOut: Date,
    opts: AvailabilityOptions = {},
  ): Promise<Map<string, FreeRoom[]>> {
    const result = new Map<string, FreeRoom[]>();
    if (hotelIds.length === 0) return result;
    const now = opts.now ?? new Date();
    const candidates = (
      await this.rooms
        .find({ hotelId: { $in: hotelIds }, isActive: true })
        .session(opts.session ?? null)
        .lean<FreeRoom[]>()
    ).filter((room) => coveredBy(room.availabilityRanges, checkIn, checkOut));
    if (candidates.length === 0) return result;

    const taken = new Set(
      (
        await this.nights
          .distinct('roomId', {
            roomId: { $in: candidates.map((r) => r._id) },
            date: { $gte: checkIn, $lt: checkOut },
            $or: [{ kind: { $ne: RoomNightKind.HELD } }, { expiresAt: { $gt: now } }],
          })
          .session(opts.session ?? null)
      ).map(String),
    );
    for (const room of candidates) {
      if (taken.has(String(room._id))) continue;
      const key = String(room.hotelId);
      result.set(key, [...(result.get(key) ?? []), room]);
    }
    return result;
  }
}

/**
 * HTL-11, A-26: a hotel can host `guests` in `rooms` rooms when it has at least that many free rooms and the `rooms`
 * free rooms with the largest max occupancy add up to at least `guests`.
 */
export function canHost(freeRooms: Pick<Room, 'maxOccupancy'>[], guests: number, rooms: number): boolean {
  if (freeRooms.length < rooms) return false;
  const largest = freeRooms
    .map((r) => r.maxOccupancy)
    .sort((a, b) => b - a)
    .slice(0, rooms);
  return largest.reduce((sum, n) => sum + n, 0) >= guests;
}
