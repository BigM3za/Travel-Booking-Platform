// Owner: Member 5. HTL-03 add a room, HTL-05 edit a room, HTL-06 deactivate or delete a room.
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { RoomNightKind } from '../common/enums';
import { dateOnlyToUtc, todayIn } from '../common/time';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schema';
import { City } from '../reference-data/schemas/city.schema';
import { CreateRoomDto, UpdateRoomDto } from './dto/room.dto';
import { activeClaimFilter, hotelNotFound, isDuplicateKey, roomNotFound } from './hotel-errors';
import { toDateOnly, toRoomView } from './hotel-views';
import { Hotel } from './schemas/hotel.schema';
import { RoomNight } from './schemas/room-night.schema';
import { Room } from './schemas/room.schema';

@Injectable()
export class RoomsService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(City.name) private readonly cities: Model<City>,
  ) {}

  /** HTL-03: room name unique within the hotel (unique index on hotelId + name gives 409). */
  async create(hotelId: string, dto: CreateRoomDto) {
    if (!(await this.hotels.exists({ _id: hotelId }))) throw hotelNotFound();
    try {
      const room = await this.rooms.create({
        hotelId: new Types.ObjectId(hotelId),
        name: dto.name,
        type: dto.type,
        beds: dto.beds,
        maxOccupancy: dto.maxOccupancy,
        pricePerNight: dto.pricePerNight,
      });
      return toRoomView(room.toObject());
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException({
          code: 'ROOM_NAME_TAKEN',
          message: `A room named "${dto.name}" already exists in this hotel`,
          details: [{ field: 'name', messages: ['already exists in this hotel'] }],
        });
      }
      throw error;
    }
  }

  /**
   * HTL-05: edit beds, occupancy and price. Reservations copy the price at hold time (HotelBooking.rooms[].pricePerNight),
   * so a price change never touches an existing reservation (A-27).
   * HTL-06: isActive false deactivates the room. Refused (409) while it has a Confirmed or unexpired Pending Payment
   * reservation from today onwards. isActive true reactivates it.
   */
  async update(hotelId: string, roomId: string, dto: UpdateRoomDto) {
    const changes: Partial<Room> = {};
    if (dto.beds !== undefined) changes.beds = dto.beds;
    if (dto.maxOccupancy !== undefined) changes.maxOccupancy = dto.maxOccupancy;
    if (dto.pricePerNight !== undefined) changes.pricePerNight = dto.pricePerNight;
    if (dto.isActive !== undefined) changes.isActive = dto.isActive;
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Send at least one field to change' });
    }
    const hotel = await this.hotels.findById(hotelId).lean();
    if (!hotel) throw hotelNotFound();
    const filter = { _id: new Types.ObjectId(roomId), hotelId: hotel._id };
    if (dto.isActive === false) return this.deactivate(hotel.cityId, filter, changes);
    const room = await this.rooms.findOneAndUpdate(
      filter,
      { $set: changes },
      { returnDocument: 'after', runValidators: true, lean: true },
    );
    if (!room) throw roomNotFound();
    return toRoomView(room);
  }

  /**
   * HTL-06: deactivating is a check (no upcoming reservation) and then a write, so the write only goes through if the
   * room's version (__v) is still the one read before the check. A hold bumps __v when it claims the room (Member 6,
   * inside its transaction). If a hold lands between our check and our write, the write matches nothing and we check
   * again, which now finds the hold (409). If our write lands first, the hold's own conditional write fails because
   * the room is no longer active. Either way, a deactivated room never keeps an upcoming reservation.
   */
  private async deactivate(
    cityId: string,
    filter: { _id: Types.ObjectId; hotelId: Types.ObjectId },
    changes: Partial<Room>,
  ) {
    const today = dateOnlyToUtc(todayIn((await this.cities.findById(cityId).lean())?.timezone ?? 'UTC'));
    for (let attempt = 0; attempt < 5; attempt++) {
      const current = await this.rooms.findOne(filter).select('__v').lean<{ __v: number }>();
      if (!current) throw roomNotFound();
      const taken = await this.nights
        .findOne({ roomId: filter._id, date: { $gte: today }, ...activeClaimFilter(new Date()) })
        .sort({ date: 1 })
        .lean();
      if (taken) {
        throw new ConflictException({
          code: 'ROOM_HAS_RESERVATIONS',
          message: `The room can't be deactivated: it has a Confirmed or Pending Payment reservation on ${toDateOnly(taken.date)}`,
        });
      }
      const room = await this.rooms.findOneAndUpdate(
        { ...filter, __v: current.__v },
        { $set: changes, $inc: { __v: 1 } },
        { returnDocument: 'after', runValidators: true, lean: true },
      );
      if (room) return toRoomView(room);
    }
    throw new ConflictException({
      code: 'CONCURRENT_UPDATE',
      message: 'The room was changed at the same time. Try again.',
    });
  }

  /**
   * HTL-06, A-25: delete only a room that was never part of any reservation, in any state. Its blocks go with it.
   * Otherwise 409: deactivate it instead, which keeps booking history intact.
   */
  async remove(hotelId: string, roomId: string): Promise<void> {
    if (!(await this.hotels.exists({ _id: hotelId }))) throw hotelNotFound();
    const id = new Types.ObjectId(roomId);
    const room = await this.rooms.findOne({ _id: id, hotelId: new Types.ObjectId(hotelId) }).lean();
    if (!room) throw roomNotFound();
    if (await this.bookings.exists({ 'rooms.roomId': id })) {
      throw new ConflictException({
        code: 'ROOM_HAS_BEEN_RESERVED',
        message: 'This room has been part of a reservation, so it can only be deactivated (PATCH with isActive: false)',
      });
    }
    const session = await this.rooms.db.startSession();
    try {
      await session.withTransaction(async () => {
        await this.rooms.deleteOne({ _id: id }, { session });
        await this.nights.deleteMany({ roomId: id, kind: RoomNightKind.BLOCKED }, { session });
      });
    } finally {
      await session.endSession();
    }
  }
}
