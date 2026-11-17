// Owner: Member 5. HTL-03 add a room, HTL-05 edit a room.
// (Availability ranges, blocks, deactivation and deletion: HTL-04, HTL-05, HTL-06.)
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CreateRoomDto, UpdateRoomDto } from './dto/room.dto';
import { toRoomView } from './hotel-views';
import { hotelNotFound } from './hotels.service';
import { Hotel } from './schemas/hotel.schema';
import { Room, RoomDocument } from './schemas/room.schema';

export function roomNotFound(): NotFoundException {
  return new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Room not found in this hotel' });
}

function isDuplicateKey(error: unknown): boolean {
  return (error as { code?: unknown })?.code === 11000;
}

@Injectable()
export class RoomsService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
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
      if (isDuplicateKey(error)) throw this.nameTaken(dto.name);
      throw error;
    }
  }

  /**
   * HTL-05: edit beds, occupancy and price. Reservations copy the price at hold time (HotelBooking.rooms[].pricePerNight),
   * so a price change never touches an existing reservation (A-27).
   */
  async update(hotelId: string, roomId: string, dto: UpdateRoomDto) {
    const changes: Partial<Room> = {};
    if (dto.beds !== undefined) changes.beds = dto.beds;
    if (dto.maxOccupancy !== undefined) changes.maxOccupancy = dto.maxOccupancy;
    if (dto.pricePerNight !== undefined) changes.pricePerNight = dto.pricePerNight;
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Send at least one field to change' });
    }
    const room = await this.rooms.findOneAndUpdate(
      this.roomFilter(hotelId, roomId),
      { $set: changes },
      { returnDocument: 'after', runValidators: true },
    );
    if (!room) throw await this.missing(hotelId);
    return toRoomView(room.toObject());
  }

  /** The room, only if it belongs to this hotel. */
  async findInHotel(hotelId: string, roomId: string): Promise<RoomDocument> {
    const room = await this.rooms.findOne(this.roomFilter(hotelId, roomId));
    if (!room) throw await this.missing(hotelId);
    return room;
  }

  protected roomFilter(hotelId: string, roomId: string) {
    if (!Types.ObjectId.isValid(roomId)) {
      throw new BadRequestException({ code: 'INVALID_ID', message: 'Invalid value for roomId' });
    }
    return { _id: new Types.ObjectId(roomId), hotelId: new Types.ObjectId(hotelId) };
  }

  protected async missing(hotelId: string): Promise<NotFoundException> {
    return (await this.hotels.exists({ _id: hotelId })) ? roomNotFound() : hotelNotFound();
  }

  private nameTaken(name: string): ConflictException {
    return new ConflictException({
      code: 'ROOM_NAME_TAKEN',
      message: `A room named "${name}" already exists in this hotel`,
      details: [{ field: 'name', messages: ['already exists in this hotel'] }],
    });
  }
}
