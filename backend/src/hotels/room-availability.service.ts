// Owner: Member 5. HTL-04 bookable ranges, HTL-05 edit/remove ranges, HTL-06 block/unblock, HTL-08 room status view.
// Model: docs/contracts/room-availability.md. Ranges live on the Room; occupied nights live in room_nights, one
// document per room per night (HELD, BOOKED or BLOCKED) with a unique index on (roomId, date) (A-45).
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { BookingStatus, RoomNightKind } from '../common/enums';
import { dateOnlyToUtc, todayIn } from '../common/time';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schema';
import { City } from '../reference-data/schemas/city.schema';
import {
  AddAvailabilityRangeDto,
  AvailabilityAction,
  BlockedReason,
  NightStatus,
  NightStatusDto,
  RoomStatusQueryDto,
  UpdateAvailabilityDto,
} from './dto/availability.dto';
import { toDateOnly, toRoomView } from './hotel-views';
import { activeClaimFilter, hotelNotFound, isDuplicateKey, roomNotFound } from './hotel-errors';
import { Hotel } from './schemas/hotel.schema';
import { RoomNight } from './schemas/room-night.schema';
import { AvailabilityRange, Room } from './schemas/room.schema';
import { DateRange, eachNight, mergeTouching, overlaps, parseRange } from './stay-dates';

/** A-503: the status view shows at most this many nights per request. */
export const MAX_STATUS_NIGHTS = 62;
/** A-503: one block covers at most this many nights. */
export const MAX_BLOCK_NIGHTS = 366;

type PlainRange = AvailabilityRange;
type PlainRoom = Room & { _id: Types.ObjectId; __v: number };

@Injectable()
export class RoomAvailabilityService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    private readonly audit: AuditLogService,
  ) {}

  /** HTL-04: add a bookable range. It must not overlap another range of the room (409 RANGE_OVERLAP). */
  async addRange(hotelId: string, roomId: string, dto: AddAvailabilityRangeDto) {
    const { start, end } = parseRange(dto.startDate, dto.endDate);
    return this.rewriteRanges(hotelId, roomId, async (ranges) => {
      const clash = ranges.find((r) => overlaps(r, { startDate: start, endDate: end }));
      if (clash) throw this.rangeOverlap(clash);
      return [...ranges, { _id: new Types.ObjectId(), startDate: start, endDate: end }];
    });
  }

  /** HTL-05, HTL-06: edit or remove a range, or block or unblock dates. */
  async update(hotelId: string, roomId: string, dto: UpdateAvailabilityDto, moderator: AuthUser) {
    switch (dto.action) {
      case AvailabilityAction.UPDATE_RANGE:
        return this.updateRange(hotelId, roomId, dto.rangeId!, dto.startDate!, dto.endDate!);
      case AvailabilityAction.REMOVE_RANGE:
        return this.removeRange(hotelId, roomId, dto.rangeId!);
      case AvailabilityAction.BLOCK:
        return this.block(hotelId, roomId, dto.startDate!, dto.endDate!, moderator);
      case AvailabilityAction.UNBLOCK:
        return this.unblock(hotelId, roomId, dto.blockId!, moderator);
    }
  }

  /**
   * HTL-05: change a range's dates. The new dates must not overlap another range, and the nights that stop being
   * bookable must not hold a Confirmed or unexpired Pending Payment reservation (409 RANGE_HAS_RESERVATIONS).
   */
  private async updateRange(hotelId: string, roomId: string, rangeId: string, startDate: string, endDate: string) {
    const { start, end } = parseRange(startDate, endDate);
    return this.rewriteRanges(hotelId, roomId, async (ranges) => {
      const current = this.findRange(ranges, rangeId);
      const others = ranges.filter((r) => r !== current);
      const clash = others.find((r) => overlaps(r, { startDate: start, endDate: end }));
      if (clash) throw this.rangeOverlap(clash);
      // Nights that were in the range and no longer are: before the new start, and from the new end.
      const lost: DateRange[] = [];
      if (start > current.startDate)
        lost.push({ startDate: current.startDate, endDate: minDate(start, current.endDate) });
      if (end < current.endDate) lost.push({ startDate: maxDate(end, current.startDate), endDate: current.endDate });
      await this.assertNoReservations(roomId, lost);
      return [...others, { _id: current._id, startDate: start, endDate: end }];
    });
  }

  /** HTL-05: remove a range, unless one of its nights holds a reservation. */
  private async removeRange(hotelId: string, roomId: string, rangeId: string) {
    return this.rewriteRanges(hotelId, roomId, async (ranges) => {
      const current = this.findRange(ranges, rangeId);
      await this.assertNoReservations(roomId, [current]);
      return ranges.filter((r) => r !== current);
    });
  }

  /**
   * HTL-06: block [start, end) for the room. In one transaction: free expired holds on those nights, then claim every
   * night as BLOCKED. If any night is booked, held or already blocked, the unique index on (roomId, date) rejects the
   * insert and the whole block rolls back (409 DATES_NOT_FREE). The same index also makes a block and a hold racing for
   * the same night end with exactly one winner.
   * GEN-07: the ROOM_DATES_BLOCKED entry is written in the same transaction, so a refused block leaves no entry.
   */
  private async block(hotelId: string, roomId: string, startDate: string, endDate: string, moderator: AuthUser) {
    const { start, end, nights } = parseRange(startDate, endDate);
    if (nights > MAX_BLOCK_NIGHTS) {
      throw new BadRequestException({
        code: 'RANGE_TOO_LONG',
        message: `A block can cover at most ${MAX_BLOCK_NIGHTS} nights`,
      });
    }
    const { hotel } = await this.loadRoom(hotelId, roomId);
    const today = await this.hotelToday(hotel.cityId);
    if (start < today) {
      throw new BadRequestException({
        code: 'DATE_IN_PAST',
        message: `startDate can't be before today in the hotel's time zone (${toDateOnly(today)})`,
      });
    }
    const blockId = new Types.ObjectId();
    const room = new Types.ObjectId(roomId);
    const now = new Date();
    try {
      await this.inTransaction(async (session) => {
        await this.nights.deleteMany(
          { roomId: room, date: { $gte: start, $lt: end }, kind: RoomNightKind.HELD, expiresAt: { $lte: now } },
          { session },
        );
        await this.nights.insertMany(
          eachNight(start, end).map((date) => ({
            hotelId: new Types.ObjectId(hotelId),
            roomId: room,
            date,
            kind: RoomNightKind.BLOCKED,
            blockId,
          })),
          { session, ordered: true },
        );
        await this.logDates(
          moderator,
          AuditAction.ROOM_DATES_BLOCKED,
          hotelId,
          roomId,
          { blockId: String(blockId), startDate, endDate, nights },
          session,
        );
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException({
          code: 'DATES_NOT_FREE',
          message:
            'Some of these nights are already booked, held by a Pending Payment reservation, or blocked. Nothing was blocked.',
        });
      }
      throw error;
    }
    return { blockId: String(blockId), startDate, endDate, nights };
  }

  /** HTL-06: lift a block by its id. GEN-07: ROOM_DATES_UNBLOCKED in the same transaction. */
  private async unblock(hotelId: string, roomId: string, blockId: string, moderator: AuthUser) {
    await this.loadRoom(hotelId, roomId);
    const block = {
      roomId: new Types.ObjectId(roomId),
      blockId: new Types.ObjectId(blockId),
      kind: RoomNightKind.BLOCKED,
    };
    let nightsReleased = 0;
    await this.inTransaction(async (session) => {
      const nights = await this.nights.find(block).session(session).sort({ date: 1 }).select('date').lean();
      if (nights.length === 0) {
        throw new NotFoundException({ code: 'BLOCK_NOT_FOUND', message: 'No such block on this room' });
      }
      nightsReleased = (await this.nights.deleteMany(block, { session })).deletedCount;
      await this.logDates(
        moderator,
        AuditAction.ROOM_DATES_UNBLOCKED,
        hotelId,
        roomId,
        {
          blockId,
          startDate: toDateOnly(nights[0].date),
          endDate: toDateOnly(new Date(nights[nights.length - 1].date.getTime() + 86_400_000)),
          nights: nightsReleased,
        },
        session,
      );
    });
    return { blockId, nightsReleased };
  }

  /** GEN-07: one audit entry for a block or unblock (target ROOM, with hotelId and the dates in details, contract §3). */
  private logDates(
    moderator: AuthUser,
    action: AuditAction,
    hotelId: string,
    roomId: string,
    details: Record<string, unknown>,
    session: ClientSession,
  ): Promise<void> {
    return this.audit.log(
      { actor: moderator, action, targetType: 'ROOM', targetId: roomId, details: { hotelId, ...details } },
      session,
    );
  }

  /**
   * HTL-08, A-48: for each room and night in [from, to): AVAILABLE, BOOKED (with the reservation reference, or the id
   * and PENDING_PAYMENT for a hold), or BLOCKED (BLOCKED_RANGE for a moderator block, NOT_OPEN outside every range).
   */
  async statusView(hotelId: string, query: RoomStatusQueryDto) {
    const { start, end, nights } = parseRange(query.from, query.to, ['from', 'to']);
    if (nights > MAX_STATUS_NIGHTS) {
      throw new BadRequestException({
        code: 'RANGE_TOO_LONG',
        message: `The status view shows at most ${MAX_STATUS_NIGHTS} nights at a time`,
      });
    }
    if (!(await this.hotels.exists({ _id: hotelId }))) throw hotelNotFound();
    const hotelObjectId = new Types.ObjectId(hotelId);
    const roomFilter: Record<string, unknown> = { hotelId: hotelObjectId };
    if (query.roomId) roomFilter._id = new Types.ObjectId(query.roomId);
    const rooms = await this.rooms.find(roomFilter).sort({ name: 1 }).lean();
    if (query.roomId && rooms.length === 0) throw roomNotFound();

    const now = new Date();
    const claims = await this.nights
      .find({ hotelId: hotelObjectId, roomId: { $in: rooms.map((r) => r._id) }, date: { $gte: start, $lt: end } })
      .lean();
    const bookingIds = [...new Set(claims.filter((c) => c.bookingId).map((c) => String(c.bookingId)))];
    const bookings = await this.bookings
      .find({ _id: { $in: bookingIds.map((id) => new Types.ObjectId(id)) } }, { reference: 1, status: 1 })
      .lean();
    const bookingById = new Map(bookings.map((b) => [String(b._id), b]));
    const claimByKey = new Map(claims.map((c) => [`${String(c.roomId)}|${c.date.getTime()}`, c]));
    const dates = eachNight(start, end);

    return {
      from: query.from,
      to: query.to,
      rooms: rooms.map((room) => ({
        roomId: String(room._id),
        name: room.name,
        type: room.type,
        isActive: room.isActive,
        nights: dates.map((date): NightStatusDto => {
          const day = toDateOnly(date);
          const claim = claimByKey.get(`${String(room._id)}|${date.getTime()}`);
          if (claim?.kind === RoomNightKind.BLOCKED) {
            return {
              date: day,
              status: NightStatus.BLOCKED,
              reason: BlockedReason.BLOCKED_RANGE,
              blockId: String(claim.blockId),
            };
          }
          const liveHold = claim?.kind === RoomNightKind.HELD && claim.expiresAt! > now;
          if (claim && (claim.kind === RoomNightKind.BOOKED || liveHold)) {
            const booking = bookingById.get(String(claim.bookingId));
            return {
              date: day,
              status: NightStatus.BOOKED,
              bookingId: String(claim.bookingId),
              bookingStatus: booking?.status ?? (liveHold ? BookingStatus.PENDING_PAYMENT : BookingStatus.CONFIRMED),
              ...(booking?.reference ? { reference: booking.reference } : {}),
            };
          }
          const open = room.availabilityRanges.some((r) => r.startDate <= date && date < r.endDate);
          if (!open) return { date: day, status: NightStatus.BLOCKED, reason: BlockedReason.NOT_OPEN };
          return { date: day, status: NightStatus.AVAILABLE };
        }),
      })),
    };
  }

  /** "Today" for a hotel: today's date in its city's time zone (A-02), as UTC midnight. */
  async hotelToday(cityId: string, now = new Date()): Promise<Date> {
    const city = await this.cities.findById(cityId).lean();
    return dateOnlyToUtc(todayIn(city?.timezone ?? 'UTC', now));
  }

  // ---------- helpers ----------

  /**
   * Reads the room, lets `change` compute the new list of ranges, merges touching ranges (A-502) and saves it only if
   * the room wasn't changed in between (optimistic check on the version key). Two parallel edits can't both pass the
   * overlap check against the same old list: the second one sees a newer version and is re-run on the new list.
   */
  private async rewriteRanges(
    hotelId: string,
    roomId: string,
    change: (ranges: PlainRange[]) => Promise<PlainRange[]>,
  ) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { room } = await this.loadRoom(hotelId, roomId);
      const next = mergeTouching(await change(room.availabilityRanges));
      const saved = await this.rooms.findOneAndUpdate(
        { _id: room._id, hotelId: room.hotelId, __v: room.__v },
        { $set: { availabilityRanges: next }, $inc: { __v: 1 } },
        { returnDocument: 'after', lean: true },
      );
      if (saved) return toRoomView(saved as PlainRoom);
    }
    throw new ConflictException({
      code: 'CONCURRENT_UPDATE',
      message: 'The room was changed at the same time. Try again.',
    });
  }

  private async loadRoom(hotelId: string, roomId: string) {
    const hotel = await this.hotels.findById(hotelId).lean();
    if (!hotel) throw hotelNotFound();
    const room = await this.rooms.findOne({ _id: new Types.ObjectId(roomId), hotelId: hotel._id }).lean<PlainRoom>();
    if (!room) throw roomNotFound();
    return { hotel, room };
  }

  private findRange(ranges: PlainRange[], rangeId: string): PlainRange {
    const range = ranges.find((r) => String(r._id) === rangeId);
    if (!range)
      throw new NotFoundException({ code: 'RANGE_NOT_FOUND', message: 'No such availability range on this room' });
    return range;
  }

  /** HTL-05: these nights must not hold a Confirmed (BOOKED) or unexpired Pending Payment (HELD) reservation. */
  private async assertNoReservations(roomId: string, ranges: DateRange[]): Promise<void> {
    if (ranges.length === 0) return;
    const taken = await this.nights
      .findOne({
        roomId: new Types.ObjectId(roomId),
        $and: [
          { $or: ranges.map((r) => ({ date: { $gte: r.startDate, $lt: r.endDate } })) },
          activeClaimFilter(new Date()),
        ],
      })
      .sort({ date: 1 })
      .lean();
    if (taken) {
      throw new ConflictException({
        code: 'RANGE_HAS_RESERVATIONS',
        message: `Availability can't be removed: the night of ${toDateOnly(taken.date)} has a Confirmed or Pending Payment reservation`,
      });
    }
  }

  private rangeOverlap(clash: PlainRange): ConflictException {
    return new ConflictException({
      code: 'RANGE_OVERLAP',
      message: `Overlaps the existing range ${toDateOnly(clash.startDate)} to ${toDateOnly(clash.endDate)}`,
    });
  }

  private async inTransaction(work: (session: ClientSession) => Promise<void>): Promise<void> {
    const session = await this.nights.db.startSession();
    try {
      await session.withTransaction(() => work(session));
    } finally {
      await session.endSession();
    }
  }
}

function minDate(a: Date, b: Date): Date {
  return a < b ? a : b;
}
function maxDate(a: Date, b: Date): Date {
  return a > b ? a : b;
}
