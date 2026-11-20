import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, ProviderType, Role, RoomNightKind } from '../../src/common/enums';
import { addDays, dateOnlyToUtc, todayIn } from '../../src/common/time';
import { HotelBooking, HotelBookingDocument } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { Hotel, HotelDocument } from '../../src/hotels/schemas/hotel.schema';
import { Room, RoomDocument } from '../../src/hotels/schemas/room.schema';
import { RoomNight, RoomNightDocument } from '../../src/hotels/schemas/room-night.schema';
import { City } from '../../src/reference-data/schemas/city.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Hotel bookings (HTL-16, HTL-18, HTL-20, HTL-22)', () => {
  let t: TestApp;
  let hotels: Model<HotelDocument>;
  let rooms: Model<RoomDocument>;
  let bookings: Model<HotelBookingDocument>;
  let roomNights: Model<RoomNightDocument>;
  let cities: Model<City>;
  let hotelCounter = 0;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@travel.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@travel.test', role: Role.USER };

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    hotels = t.app.get(getModelToken(Hotel.name));
    rooms = t.app.get(getModelToken(Room.name));
    bookings = t.app.get(getModelToken(HotelBooking.name));
    roomNights = t.app.get(getModelToken(RoomNight.name));
    cities = t.app.get(getModelToken(City.name));
    await Promise.all([hotels.init(), rooms.init(), bookings.init(), roomNights.init()]);
  });

  afterAll(async () => { await t.close(); });

  beforeEach(async () => {
    await roomNights.deleteMany({});
    await bookings.deleteMany({});
    await rooms.deleteMany({});
    await hotels.deleteMany({});
  });

  it('holds every requested room-night and snapshots room prices and hotel policies', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    const response = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA, roomB])).expect(201);

    expect(response.body).toMatchObject({ status: BookingStatus.PENDING_PAYMENT, nights: 2, total: 200, currency: 'USD', rooms: [{ pricePerNight: 50 }, { pricePerNight: 50 }] });
    expect(new Date(response.body.expiresAt).getTime()).toBeGreaterThan(Date.now());
    const bookingId = response.body._id ?? response.body.id;
    const stored = await bookings.findById(bookingId).lean();
    expect(stored).not.toBeNull();
    expect(await roomNights.countDocuments({ bookingId: stored!._id, kind: RoomNightKind.HELD })).toBe(4);
    expect(stored?.policySnapshot).toMatchObject({ checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [{ daysBefore: 0, refundPercent: 100 }] });
  });

  it('rolls back the whole multi-room reservation if any room-night is occupied', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    await roomNights.create({ hotelId: hotel._id, roomId: roomB._id, date: new Date('2030-01-02T00:00:00.000Z'), kind: RoomNightKind.BLOCKED, blockId: new Types.ObjectId() });

    const response = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA, roomB])).expect(409);

    expect(response.body.code).toBe('ROOM_NOT_AVAILABLE');
    expect(await bookings.countDocuments({})).toBe(0);
    expect(await roomNights.countDocuments({ kind: RoomNightKind.HELD })).toBe(0);
    expect(await roomNights.countDocuments({ kind: RoomNightKind.BLOCKED })).toBe(1);
  });

  it('allows only one of two concurrent holds for the same room and dates', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const results = await Promise.all([
      t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])),
      t.http.post('/api/hotel-bookings').set(...asUser(bob)).send(holdBody(hotel, [roomA])),
    ]);

    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status === 409)).toHaveLength(1);
    expect(await bookings.countDocuments({})).toBe(1);
    expect(await roomNights.countDocuments({ kind: RoomNightKind.HELD })).toBe(2);
  });

  it('never lets a hold and concurrent availability-range removal both succeed', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { hotel, roomA } = await createHotelWithRooms();
      const moderator: AuthUser = {
        id: new Types.ObjectId().toString(),
        email: `mod-${attempt}@travel.test`,
        role: Role.HOTEL_MODERATOR,
        moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotel._id.toString() },
      };
      const rangeId = String(roomA.availabilityRanges[0]._id);

      const [holdResult, removalResult] = await Promise.all([
        t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])),
        t.http
          .patch(`/api/hotels/${hotel._id}/rooms/${roomA._id}/availability`)
          .set(...asUser(moderator))
          .send({ action: 'REMOVE_RANGE', rangeId }),
      ]);

      expect([201, 409]).toContain(holdResult.status);
      expect([200, 404, 409]).toContain(removalResult.status);
      expect(holdResult.status === 201 && removalResult.status === 200).toBe(false);
    }
  });

  it('allows a children-only room when the reservation has an adult in another room', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    const body = holdBody(hotel, [roomA, roomB]);
    body.rooms[0] = { roomId: roomA._id.toString(), adults: 2, childrenAges: [] };
    body.rooms[1] = { roomId: roomB._id.toString(), adults: 0, childrenAges: [8, 10] };

    const response = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(body).expect(201);

    expect(response.body.rooms.map((room: { adults: number; childrenAges: number[] }) => [room.adults, room.childrenAges.length])).toEqual([[2, 0], [0, 2]]);
  });

  it('rejects a reservation when all rooms have zero adults', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    const body = holdBody(hotel, [roomA, roomB]);
    body.rooms = [
      { roomId: roomA._id.toString(), adults: 0, childrenAges: [8] },
      { roomId: roomB._id.toString(), adults: 0, childrenAges: [10] },
    ];

    await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(body).expect(400);
  });

  it('expires an elapsed hold, releases its nights, and allows a new hold', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const created = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);
    const bookingId = created.body._id ?? created.body.id;
    await bookings.updateOne({ _id: bookingId }, { $set: { expiresAt: new Date(Date.now() - 1) } });

    await t.app.get(HotelBookingsService).expireExpiredHolds();

    const expired = await bookings.findById(bookingId).lean();
    expect(expired?.status).toBe(BookingStatus.EXPIRED);
    expect(await roomNights.countDocuments({ bookingId: expired!._id })).toBe(0);
    await t.http.post('/api/hotel-bookings').set(...asUser(bob)).send(holdBody(hotel, [roomA])).expect(201);
  });

  it('compares hotel check-in and checkout by the hotel local calendar date', async () => {
    for (const timezone of ['Africa/Cairo', 'America/New_York']) {
      const localToday = todayIn(timezone);
      const { hotel, roomA } = await createHotelWithRooms(timezone, dateOnlyToUtc(addDays(localToday, -1)), dateOnlyToUtc(addDays(localToday, 3)));
      const body = holdBody(hotel, [roomA]);
      body.checkIn = localToday;
      body.checkOut = addDays(localToday, 1);
      await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(body).expect(201);

      body.checkIn = addDays(localToday, -1);
      body.checkOut = localToday;
      await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(body).expect(400);
    }
  });

  it('does not complete a stay on its checkout date in a UTC-negative hotel zone', async () => {
    const timezone = 'America/New_York';
    const localToday = todayIn(timezone);
    const { hotel, roomA } = await createHotelWithRooms(timezone, dateOnlyToUtc(addDays(localToday, -1)), dateOnlyToUtc(addDays(localToday, 2)));
    const body = holdBody(hotel, [roomA]);
    body.checkIn = localToday;
    body.checkOut = addDays(localToday, 1);
    const created = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(body).expect(201);
    const bookingId = created.body._id ?? created.body.id;
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.CONFIRMED, checkOut: dateOnlyToUtc(localToday) } });

    await t.app.get(HotelBookingsService).completePastBookings();

    expect((await bookings.findById(bookingId).lean())?.status).toBe(BookingStatus.CONFIRMED);
  });

  it('lists only an owner’s bookings and returns the same 404 for another user', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const created = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);

    const bookingId = created.body._id ?? created.body.id;
    const list = await t.http.get('/api/hotel-bookings').set(...asUser(alice)).expect(200);
    expect(list.body).toMatchObject({ total: 1, items: [{ status: BookingStatus.PENDING_PAYMENT, group: 'UPCOMING' }] });
    await t.http.get(`/api/hotel-bookings/${bookingId}`).set(...asUser(bob)).expect(404);
    await t.http.get(`/api/hotel-bookings/${bookingId}`).set(...asUser(alice)).expect(200);
  });

  it('restricts the hotel reservations view to its assigned moderator', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    const moderator: AuthUser = { id: new Types.ObjectId().toString(), email: 'mod@travel.test', role: Role.HOTEL_MODERATOR, moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotel._id.toString() } };
    await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);

    await t.http.get(`/api/hotels/${hotel._id}/reservations`).set(...asUser(moderator)).expect(200);
    await t.http.get(`/api/hotels/${hotel._id}/reservations`).set(...asUser(bob)).expect(403);
    await t.http.post('/api/hotel-bookings').set(...asUser(moderator)).send(holdBody(hotel, [roomB])).expect(403);
  });

  async function createHotelWithRooms(timezone = 'UTC', availabilityStart = new Date('2029-12-31T00:00:00.000Z'), availabilityEnd = new Date('2030-01-10T00:00:00.000Z')) {
    const suffix = ++hotelCounter;
    const cityId = `member6-test-city-${suffix}`;
    await cities.create({ _id: cityId, cityId, name: 'Test City', countryCode: 'DE', timezone });
    const hotel = await hotels.create({ name: `Member 6 Hotel ${suffix}`, address: '1 Test Street', cityId, countryCode: 'DE', starClass: 4, policies: { checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [{ daysBefore: 0, refundPercent: 100 }] } });
    const availabilityRanges = [{ startDate: availabilityStart, endDate: availabilityEnd }];
    const roomA = await rooms.create({ hotelId: hotel._id, name: `A-${suffix}`, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 50, availabilityRanges, isActive: true });
    const roomB = await rooms.create({ hotelId: hotel._id, name: `B-${suffix}`, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 50, availabilityRanges, isActive: true });
    return { hotel, roomA, roomB };
  }

  function holdBody(hotel: HotelDocument, selectedRooms: RoomDocument[]): { hotelId: string; checkIn: string; checkOut: string; rooms: { roomId: string; adults: number; childrenAges: number[] }[] } {
    return {
      hotelId: hotel._id.toString(), checkIn: '2030-01-01', checkOut: '2030-01-03',
      rooms: selectedRooms.map((room) => ({ roomId: room._id.toString(), adults: 1, childrenAges: [] })),
    };
  }
});
