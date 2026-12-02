import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { HOLD_MINUTES, PLATFORM_CURRENCY } from '../common/constants';
import { BookingStatus, BookingType, RoomNightKind } from '../common/enums';
import { dateOnlyToUtc, todayIn } from '../common/time';
import { AvailabilityService } from '../hotels/availability.service';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { Room } from '../hotels/schemas/room.schema';
import { RoomNight } from '../hotels/schemas/room-night.schema';
import { User } from '../accounts/schemas/user.schema';
import { Payment } from '../payments/schemas/payment.schema';
import { Refund } from '../payments/schemas/refund.schema';
import { City } from '../reference-data/schemas/city.schema';
import { CreateHotelBookingDto } from './dto/create-hotel-booking.dto';
import { HotelBookingListQueryDto } from './dto/hotel-booking-query.dto';
import { HotelBooking } from './schemas/hotel-booking.schema';

type RoomWithVersion = Room & { _id: Types.ObjectId; __v: number };

@Injectable()
export class HotelBookingsService {
  constructor(
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    @InjectModel(RoomNight.name) private readonly nights: Model<RoomNight>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(Refund.name) private readonly refunds: Model<Refund>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly availability: AvailabilityService,
  ) {}

  async create(userId: string, dto: CreateHotelBookingDto) {
    const checkIn = this.dateOnly(dto.checkIn, 'checkIn');
    const checkOut = this.dateOnly(dto.checkOut, 'checkOut');
    const nightsCount = (checkOut.getTime() - checkIn.getTime()) / 86_400_000;
    if (!Number.isInteger(nightsCount) || nightsCount < 1) throw new BadRequestException({ code: 'INVALID_STAY', message: 'Check-out must be after check-in.' });
    const hotel = await this.hotels.findOne({ _id: dto.hotelId, isActive: true }).lean();
    if (!hotel) throw new NotFoundException({ code: 'HOTEL_NOT_FOUND', message: 'Active hotel not found.' });
    const city = await this.cities.findById(hotel.cityId).lean();
    if (!city) throw new NotFoundException({ code: 'CITY_NOT_FOUND', message: 'Hotel city not found.' });
    const localToday = dateOnlyToUtc(todayIn(city.timezone));
    if (checkIn < localToday) throw new BadRequestException({ code: 'CHECK_IN_IN_PAST', message: 'Check-in must be today or later in the hotel’s local time zone.' });
    const ids = dto.rooms.map((room) => new Types.ObjectId(room.roomId));
    if (new Set(ids.map(String)).size !== ids.length) throw new BadRequestException({ code: 'DUPLICATE_ROOM', message: 'Each room may be included only once.' });
    const now = new Date();
    const expiresAt = new Date(now.getTime() + HOLD_MINUTES * 60_000);
    const bookingId = new Types.ObjectId();
    const session = await this.bookings.db.startSession();
    try {
      await session.withTransaction(async () => {
        await this.nights.deleteMany({ roomId: { $in: ids }, date: { $gte: checkIn, $lt: checkOut }, kind: RoomNightKind.HELD, expiresAt: { $lte: now } }, { session });

        const rooms = await this.rooms
          .find({ _id: { $in: ids }, hotelId: hotel._id, isActive: true })
          .session(session)
          .lean<RoomWithVersion[]>();
        if (rooms.length !== ids.length) throw new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'One or more rooms were not found in this hotel.' });
        const roomsById = new Map(rooms.map((room) => [String(room._id), room]));

        // Use the shared search rule in this transaction: active room and hotel, full range coverage, and no live claims.
        const freeRooms = await this.availability.findFreeRooms(hotel._id, checkIn, checkOut, { session, now });
        const freeById = new Map(freeRooms.map((room) => [String(room._id), room]));
        if (ids.some((id) => !freeById.has(String(id)))) {
          throw new ConflictException({ code: 'ROOM_NOT_AVAILABLE', message: 'One or more rooms are no longer available for these dates.' });
        }

        const reserved = dto.rooms.map((requested) => {
          const room = freeById.get(requested.roomId)!;
          const guests = requested.adults + (requested.childrenAges?.length ?? 0);
          if (guests < 1 || guests > room.maxOccupancy) throw new BadRequestException({ code: 'INVALID_OCCUPANCY', message: `Room ${room.name} requires at least one guest and cannot exceed ${room.maxOccupancy} guests.` });
          const subtotal = Math.round(room.pricePerNight * nightsCount * 100) / 100;
          return { roomId: room._id, roomName: room.name, roomType: room.type, maxOccupancy: room.maxOccupancy, pricePerNight: room.pricePerNight, adults: requested.adults, childrenAges: requested.childrenAges ?? [], subtotal };
        });
        if (reserved.reduce((total, room) => total + room.adults, 0) < 1) {
          throw new BadRequestException({ code: 'INVALID_OCCUPANCY', message: 'A reservation needs at least one adult.' });
        }

        // Recheck active status and range coverage in the room write, using the version from the shared pre-check.
        // Incrementing it makes concurrent range edits/deactivation conflict with this hold.
        for (const reservedRoom of reserved) {
          const checked = freeById.get(String(reservedRoom.roomId))!;
          const roomSnapshot = roomsById.get(String(reservedRoom.roomId))!;
          const roomWrite = await this.rooms.updateOne(
            {
              _id: checked._id,
              hotelId: hotel._id,
              isActive: true,
              availabilityRanges: { $elemMatch: { startDate: { $lte: checkIn }, endDate: { $gte: checkOut } } },
              __v: roomSnapshot.__v,
            },
            { $inc: { __v: 1 } },
            { session },
          );
          if (roomWrite.modifiedCount !== 1) {
            throw new ConflictException({ code: 'ROOM_NOT_AVAILABLE', message: 'One or more rooms are no longer available for these dates.' });
          }
        }

        const booking = {
          _id: bookingId, userId: new Types.ObjectId(userId), hotelId: hotel._id, hotelName: hotel.name, cityId: hotel.cityId,
          status: BookingStatus.PENDING_PAYMENT, checkIn, checkOut, nights: nightsCount, rooms: reserved,
          total: Math.round(reserved.reduce((sum, room) => sum + room.subtotal, 0) * 100) / 100,
          currency: PLATFORM_CURRENCY, policySnapshot: { cancellationTiers: hotel.policies.cancellationTiers, checkInTime: hotel.policies.checkInTime, checkOutTime: hotel.policies.checkOutTime }, expiresAt,
        };
        await this.bookings.create([booking], { session });
        const claims = reserved.flatMap((room) => Array.from({ length: nightsCount }, (_, i) => ({
          hotelId: hotel._id, roomId: room.roomId, date: new Date(checkIn.getTime() + i * 86_400_000), kind: RoomNightKind.HELD,
          bookingId, expiresAt,
        })));
        await this.nights.insertMany(claims, { session, ordered: true });
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) throw new ConflictException({ code: 'ROOM_NOT_AVAILABLE', message: 'One or more rooms are no longer available for these dates.' });
      throw error;
    } finally { await session.endSession(); }
    return this.bookings.findById(bookingId).lean();
  }

  async listForUser(userId: string, query: HotelBookingListQueryDto) {
    await this.expireStaleForUser(userId);
    await this.completePastForUser(userId);
    const docs = await this.bookings.find({ userId: new Types.ObjectId(userId) }).sort({ checkIn: -1, _id: 1 }).lean();
    const eligible = docs.map((booking) => ({ booking, group: this.groupOf(booking) }))
      .filter(({ booking, group }) => query.status === BookingStatus.EXPIRED ? booking.status === BookingStatus.EXPIRED : booking.status !== BookingStatus.EXPIRED && (!query.group || query.group === group));
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const start = (page - 1) * limit;
    return { items: eligible.slice(start, start + limit).map(({ booking, group }) => ({ ...booking, id: String(booking._id), group })), page, limit, total: eligible.length, totalPages: Math.ceil(eligible.length / limit) };
  }

  async listForHotel(hotelId: string, query: HotelBookingListQueryDto) {
    if (!Types.ObjectId.isValid(hotelId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Hotel id is invalid.' });
    const hotelExists = await this.hotels.exists({ _id: new Types.ObjectId(hotelId) });
    if (!hotelExists) throw new NotFoundException({ code: 'HOTEL_NOT_FOUND', message: 'Hotel not found.' });
    const filter: Record<string, unknown> = { hotelId: new Types.ObjectId(hotelId) };
    if (query.status === BookingStatus.EXPIRED) filter.status = BookingStatus.EXPIRED;
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const [items, total] = await Promise.all([
      this.bookings.find(filter).sort({ checkIn: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      this.bookings.countDocuments(filter),
    ]);
    // HTL-22 "guest, dates, status": the guest's name only (A-605), never their email, password data or tokens.
    const guests = await this.users.find({ _id: { $in: [...new Set(items.map((b) => String(b.userId)))].map((id) => new Types.ObjectId(id)) } }).select('name').lean();
    const names = new Map(guests.map((guest) => [String(guest._id), guest.name]));
    return {
      items: items.map((booking) => ({ ...booking, id: String(booking._id), guestName: names.get(String(booking.userId)) ?? null })),
      page, limit, total, totalPages: Math.ceil(total / limit),
    };
  }

  async getForUser(userId: string, bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Booking id is invalid.' });
    const filter = { _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) };
    let booking = await this.bookings.findOne(filter).lean();
    if (!booking) throw new NotFoundException({ code: 'HOTEL_BOOKING_NOT_FOUND', message: 'Hotel booking not found.' });
    if (booking.status === BookingStatus.PENDING_PAYMENT && booking.expiresAt <= new Date()) {
      await this.expireBooking(booking._id);
      booking = await this.bookings.findOne(filter).lean();
    }
    if (!booking) throw new NotFoundException({ code: 'HOTEL_BOOKING_NOT_FOUND', message: 'Hotel booking not found.' });
    await this.completeBookingIfPast(booking);
    const current = await this.bookings.findOne(filter).lean();
    if (!current) throw new NotFoundException({ code: 'HOTEL_BOOKING_NOT_FOUND', message: 'Hotel booking not found.' });
    // PAY-03: the latest payment attempt and the latest refund, projected without Stripe ids or secrets.
    const [payment, refund] = await Promise.all([
      this.payments.findOne({ bookingType: BookingType.HOTEL, bookingId: current._id })
        .select('_id status amount currency succeededAt').sort({ attempt: -1, createdAt: -1 }).lean(),
      this.refunds.findOne({ bookingType: BookingType.HOTEL, bookingId: current._id })
        .select('_id status amount refundPercent failureMessage').sort({ createdAt: -1, _id: -1 }).lean(),
    ]);
    return {
      ...current,
      id: String(current._id),
      payment: payment
        ? { id: String(payment._id), status: payment.status, amount: payment.amount, currency: payment.currency, succeededAt: payment.succeededAt ?? null }
        : null,
      refund: refund
        ? { id: String(refund._id), status: refund.status, amount: refund.amount, refundPercent: refund.refundPercent, ...(refund.failureMessage ? { failureMessage: refund.failureMessage } : {}) }
        : null,
    };
  }

  async expireExpiredHolds(): Promise<number> {
    const stale = await this.bookings.find({ status: BookingStatus.PENDING_PAYMENT, expiresAt: { $lte: new Date() } }, { _id: 1, expiresAt: 1 }).lean();
    for (const booking of stale) await this.expireBooking(booking._id);
    return stale.length;
  }

  async completePastBookings(): Promise<number> {
    const today = new Date();
    const confirmed = await this.bookings.find({ status: BookingStatus.CONFIRMED, checkOut: { $lt: today } }).lean();
    let completed = 0;
    for (const booking of confirmed) {
      if (await this.completeBookingIfPast(booking)) completed += 1;
    }
    return completed;
  }

  private async expireStaleForUser(userId: string): Promise<void> {
    const stale = await this.bookings.find({ userId: new Types.ObjectId(userId), status: BookingStatus.PENDING_PAYMENT, expiresAt: { $lte: new Date() } }, { _id: 1, expiresAt: 1 }).lean();
    for (const booking of stale) await this.expireBooking(booking._id);
  }

  private async expireBooking(id: Types.ObjectId): Promise<void> {
    const session = await this.bookings.db.startSession();
    try {
      await session.withTransaction(async () => {
        const changed = await this.bookings.updateOne({ _id: id, status: BookingStatus.PENDING_PAYMENT, expiresAt: { $lte: new Date() } }, { $set: { status: BookingStatus.EXPIRED, expiryReason: 'HOLD_TIMEOUT' } }, { session });
        if (changed.modifiedCount) await this.nights.deleteMany({ bookingId: id }, { session });
      });
    } finally { await session.endSession(); }
  }

  private async completePastForUser(userId: string): Promise<void> {
    const confirmed = await this.bookings.find({ userId: new Types.ObjectId(userId), status: BookingStatus.CONFIRMED }).lean();
    for (const booking of confirmed) await this.completeBookingIfPast(booking);
  }

  private async completeBookingIfPast(booking: HotelBooking & { _id: Types.ObjectId }): Promise<boolean> {
    if (booking.status !== BookingStatus.CONFIRMED) return false;
    const city = await this.cities.findById(booking.cityId).lean();
    if (!city) return false;
    const today = dateOnlyToUtc(todayIn(city.timezone));
    if (today.getTime() <= booking.checkOut.getTime()) return false;
    const result = await this.bookings.updateOne({ _id: booking._id, status: BookingStatus.CONFIRMED }, { $set: { status: BookingStatus.COMPLETED, completedAt: new Date() } });
    return result.modifiedCount > 0;
  }

  private groupOf(booking: HotelBooking): 'UPCOMING' | 'PAST' | 'CANCELLED' {
    if (booking.status === BookingStatus.CANCELLED) return 'CANCELLED';
    if (booking.status === BookingStatus.COMPLETED) return 'PAST';
    if (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.PENDING_PAYMENT) return 'UPCOMING';
    return booking.checkOut <= new Date() ? 'PAST' : 'UPCOMING';
  }

  private dateOnly(value: string, field: string): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException({ code: 'INVALID_DATE', message: `${field} must use YYYY-MM-DD.` });
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new BadRequestException({ code: 'INVALID_DATE', message: `${field} is not a valid calendar date.` });
    return parsed;
  }
}
