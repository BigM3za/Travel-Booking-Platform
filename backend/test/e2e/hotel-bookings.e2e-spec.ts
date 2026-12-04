import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, BookingType, CancelledBy, PaymentStatus, ProviderType, RefundStatus, Role, RoomNightKind } from '../../src/common/enums';
import { addDays, dateOnlyToUtc, todayIn } from '../../src/common/time';
import { HotelBooking, HotelBookingDocument } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { HotelBookingsService } from '../../src/hotel-bookings/hotel-bookings.service';
import { Hotel, HotelDocument } from '../../src/hotels/schemas/hotel.schema';
import { Room, RoomDocument } from '../../src/hotels/schemas/room.schema';
import { RoomNight, RoomNightDocument } from '../../src/hotels/schemas/room-night.schema';
import { User } from '../../src/accounts/schemas/user.schema';
import { Payment } from '../../src/payments/schemas/payment.schema';
import { Refund } from '../../src/payments/schemas/refund.schema';
import { City } from '../../src/reference-data/schemas/city.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Hotel bookings (HTL-16, HTL-18, HTL-20, HTL-22)', () => {
  let t: TestApp;
  let hotels: Model<HotelDocument>;
  let rooms: Model<RoomDocument>;
  let bookings: Model<HotelBookingDocument>;
  let roomNights: Model<RoomNightDocument>;
  let cities: Model<City>;
  let payments: Model<Payment>;
  let refunds: Model<Refund>;
  let users: Model<User>;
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
    payments = t.app.get(getModelToken(Payment.name));
    refunds = t.app.get(getModelToken(Refund.name));
    users = t.app.get(getModelToken(User.name));
    await Promise.all([hotels.init(), rooms.init(), bookings.init(), roomNights.init(), payments.init(), refunds.init()]);
  });

  afterAll(async () => { await t.close(); });

  beforeEach(async () => {
    await refunds.deleteMany({});
    await users.deleteMany({});
    await payments.deleteMany({});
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

  it('lets exactly as many of N parallel holds succeed as there are free rooms (HTL-18 concurrency)', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    const roomC = await rooms.create({ hotelId: hotel._id, name: `C-${hotelCounter}`, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 50, availabilityRanges: roomA.availabilityRanges, isActive: true });
    const free = [roomA, roomB, roomC];
    const users = Array.from({ length: 12 }, (_, i): AuthUser => ({ id: new Types.ObjectId().toString(), email: `racer${i}@travel.test`, role: Role.USER }));

    // 12 users race for 3 rooms (4 per room) at the same moment.
    const results = await Promise.all(users.map((user, i) =>
      t.http.post('/api/hotel-bookings').set(...asUser(user)).send(holdBody(hotel, [free[i % free.length]]))));

    expect(results.filter((result) => result.status === 201)).toHaveLength(3);
    expect(results.filter((result) => result.status === 409)).toHaveLength(9);
    const held = await bookings.find({}).lean();
    expect(held).toHaveLength(3);
    expect(new Set(held.map((booking) => String(booking.rooms[0].roomId))).size).toBe(3);
    expect(await roomNights.countDocuments({ kind: RoomNightKind.HELD })).toBe(6);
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

  it('documents a response schema for every hotel-booking route in Swagger (HTL-16, HTL-17, HTL-20, HTL-22)', async () => {
    const doc = (await t.http.get('/api/docs-json').expect(200)).body;
    const schemaOf = (path: string, method: string, status: string) => doc.paths[path][method].responses[status].content['application/json'].schema;

    expect(schemaOf('/api/hotel-bookings', 'post', '201')).toEqual({ $ref: '#/components/schemas/HotelBookingDto' });
    expect(schemaOf('/api/hotel-bookings/{id}', 'get', '200').$ref).toMatch(/^#\/components\/schemas\/HotelBooking/);
    expect(JSON.stringify(schemaOf('/api/hotel-bookings', 'get', '200'))).toContain('HotelBookingListItemDto');
    expect(JSON.stringify(schemaOf('/api/hotels/{id}/reservations', 'get', '200'))).toContain('HotelReservationItemDto');
    expect(Object.keys(doc.components.schemas.HotelBookingDto.properties)).toEqual(expect.arrayContaining(['status', 'rooms', 'total', 'expiresAt', 'policySnapshot']));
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

  it('shows the latest payment and refund status on my reservation details without Stripe ids (PAY-03)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const created = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);
    const bookingId = String(created.body._id ?? created.body.id);

    const before = await t.http.get(`/api/hotel-bookings/${bookingId}`).set(...asUser(alice)).expect(200);
    expect(before.body).toMatchObject({ id: bookingId, payment: null, refund: null });

    const owner = new Types.ObjectId(alice.id);
    const booking = new Types.ObjectId(bookingId);
    await payments.create({ bookingType: BookingType.HOTEL, bookingId: booking, userId: owner, amount: 100, status: PaymentStatus.FAILED, attempt: 1, stripePaymentIntentId: 'pi_failed_secret' });
    const [paid] = await payments.create([{ bookingType: BookingType.HOTEL, bookingId: booking, userId: owner, amount: 100, status: PaymentStatus.SUCCEEDED, attempt: 2, succeededAt: new Date(), stripePaymentIntentId: 'pi_paid_secret' }]);
    const [refund] = await refunds.create([{ paymentId: paid._id, bookingType: BookingType.HOTEL, bookingId: booking, userId: owner, amount: 50, refundPercent: 50, cancelledBy: CancelledBy.USER, status: RefundStatus.FAILED, failureMessage: 'Card expired', stripeRefundId: 're_secret' }]);

    const after = await t.http.get(`/api/hotel-bookings/${bookingId}`).set(...asUser(alice)).expect(200);
    expect(after.body.payment).toEqual({ id: String(paid._id), status: PaymentStatus.SUCCEEDED, amount: 100, currency: 'USD', succeededAt: expect.any(String) });
    expect(after.body.refund).toEqual({ id: String(refund._id), status: RefundStatus.FAILED, amount: 50, refundPercent: 50, failureMessage: 'Card expired' });
    expect(JSON.stringify(after.body)).not.toMatch(/pi_|re_secret/);
    await t.http.get(`/api/hotel-bookings/${bookingId}`).set(...asUser(bob)).expect(404);
  });

  it('totals each room as nights x its price at booking time and keeps that price after a room edit (HTL-16)', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    await rooms.updateOne({ _id: roomB._id }, { $set: { pricePerNight: 80 } });

    const response = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA, roomB])).expect(201);

    expect(response.body).toMatchObject({ nights: 2, total: 260, rooms: [{ pricePerNight: 50, subtotal: 100 }, { pricePerNight: 80, subtotal: 160 }] });
    await rooms.updateOne({ _id: roomB._id }, { $set: { pricePerNight: 999 } });
    const stored = await bookings.findById(response.body._id ?? response.body.id).lean();
    expect(stored).toMatchObject({ total: 260, rooms: [{ pricePerNight: 50 }, { pricePerNight: 80 }] });
  });

  it('rejects occupancy above the room maximum, child ages outside 0-17, duplicate rooms and rooms of another hotel (HTL-16)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const { roomA: foreignRoom } = await createHotelWithRooms();

    const overfull = holdBody(hotel, [roomA]);
    overfull.rooms[0] = { roomId: roomA._id.toString(), adults: 2, childrenAges: [5] };
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(overfull).expect(400)).body.code).toBe('INVALID_OCCUPANCY');

    const adultAgedChild = holdBody(hotel, [roomA]);
    adultAgedChild.rooms[0] = { roomId: roomA._id.toString(), adults: 1, childrenAges: [18] };
    await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(adultAgedChild).expect(400);

    const duplicate = holdBody(hotel, [roomA, roomA]);
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(duplicate).expect(400)).body.code).toBe('DUPLICATE_ROOM');

    const foreign = holdBody(hotel, [roomA, foreignRoom]);
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(foreign).expect(404)).body.code).toBe('ROOM_NOT_FOUND');

    expect(await bookings.countDocuments({})).toBe(0);
    expect(await roomNights.countDocuments({})).toBe(0);
  });

  it('holds for 10 minutes and rejects overlap with a Confirmed reservation or another unexpired hold (HTL-18)', async () => {
    const { hotel, roomA, roomB } = await createHotelWithRooms();
    const before = Date.now();
    const held = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);
    const holdMs = new Date(held.body.expiresAt).getTime() - before;
    expect(holdMs).toBeGreaterThan(9.9 * 60_000);
    expect(holdMs).toBeLessThanOrEqual(10 * 60_000 + 5_000);

    const overlappingHold = holdBody(hotel, [roomA]);
    overlappingHold.checkIn = '2030-01-02';
    overlappingHold.checkOut = '2030-01-04';
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(bob)).send(overlappingHold).expect(409)).body.code).toBe('ROOM_NOT_AVAILABLE');

    await roomNights.create({ hotelId: hotel._id, roomId: roomB._id, date: new Date('2030-01-01T00:00:00.000Z'), kind: RoomNightKind.BOOKED, bookingId: new Types.ObjectId() });
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(bob)).send(holdBody(hotel, [roomB])).expect(409)).body.code).toBe('ROOM_NOT_AVAILABLE');
    expect(await bookings.countDocuments({})).toBe(1);
  });

  it('lets an elapsed hold be replaced even before the expiry job runs (HTL-18)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const first = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);
    const firstId = new Types.ObjectId(first.body._id ?? first.body.id);
    const past = new Date(Date.now() - 1000);
    await bookings.updateOne({ _id: firstId }, { $set: { expiresAt: past } });
    await roomNights.updateMany({ bookingId: firstId }, { $set: { expiresAt: past } });

    await t.http.post('/api/hotel-bookings').set(...asUser(bob)).send(holdBody(hotel, [roomA])).expect(201);
    expect(await roomNights.countDocuments({ bookingId: firstId })).toBe(0);
  });

  it('requires valid dates inside the room availability range (HTL-18)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const sameDay = holdBody(hotel, [roomA]);
    sameDay.checkOut = sameDay.checkIn;
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(sameDay).expect(400)).body.code).toBe('INVALID_STAY');

    const reversed = holdBody(hotel, [roomA]);
    reversed.checkIn = '2030-01-03';
    reversed.checkOut = '2030-01-01';
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(reversed).expect(400)).body.code).toBe('INVALID_STAY');

    const impossible = holdBody(hotel, [roomA]);
    impossible.checkOut = '2030-02-30';
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(impossible).expect(400)).body.code).toBe('INVALID_DATE');

    const outsideRange = holdBody(hotel, [roomA]);
    outsideRange.checkIn = '2030-01-08';
    outsideRange.checkOut = '2030-01-12';
    expect((await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(outsideRange).expect(409)).body.code).toBe('ROOM_NOT_AVAILABLE');
    expect(await bookings.countDocuments({})).toBe(0);
  });

  it('marks a Confirmed stay Completed once its checkout date has passed (HTL-23 transition)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const created = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [roomA])).expect(201);
    const bookingId = created.body._id ?? created.body.id;
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.CONFIRMED, checkIn: dateOnlyToUtc('2020-01-01'), checkOut: dateOnlyToUtc('2020-01-03') } });

    expect(await t.app.get(HotelBookingsService).completePastBookings()).toBe(1);
    expect((await bookings.findById(bookingId).lean())?.status).toBe(BookingStatus.COMPLETED);
  });

  it('groups my reservations as Upcoming, Past and Cancelled, hides Expired by default and filters by group (HTL-20)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const template = await createTemplateBooking(hotel, roomA);
    const upcoming = await cloneBooking(template, { status: BookingStatus.CONFIRMED, reference: 'HB-AAA001' });
    const past = await cloneBooking(template, { status: BookingStatus.COMPLETED, reference: 'HB-AAA002' });
    const cancelled = await cloneBooking(template, { status: BookingStatus.CANCELLED, reference: 'HB-AAA003' });
    const expired = await cloneBooking(template, { status: BookingStatus.EXPIRED });

    const all = await t.http.get('/api/hotel-bookings').set(...asUser(alice)).expect(200);
    const groups = Object.fromEntries(all.body.items.map((item: { id: string; group: string }) => [item.id, item.group]));
    expect(all.body.total).toBe(4);
    expect(groups).toMatchObject({ [template]: 'UPCOMING', [upcoming]: 'UPCOMING', [past]: 'PAST', [cancelled]: 'CANCELLED' });
    expect(groups).not.toHaveProperty(expired);
    expect(all.body.items.find((item: { id: string }) => item.id === upcoming)).toMatchObject({ reference: 'HB-AAA001', hotelName: hotel.name, total: 100, status: BookingStatus.CONFIRMED, rooms: [{ roomName: roomA.name, adults: 1 }] });

    const cancelledOnly = await t.http.get('/api/hotel-bookings?group=CANCELLED').set(...asUser(alice)).expect(200);
    expect(cancelledOnly.body).toMatchObject({ total: 1, items: [{ id: cancelled, group: 'CANCELLED' }] });
    const pastOnly = await t.http.get('/api/hotel-bookings?group=PAST').set(...asUser(alice)).expect(200);
    expect(pastOnly.body).toMatchObject({ total: 1, items: [{ id: past }] });
    const expiredOnly = await t.http.get('/api/hotel-bookings?status=EXPIRED').set(...asUser(alice)).expect(200);
    expect(expiredOnly.body).toMatchObject({ total: 1, items: [{ id: expired }] });
    await t.http.get('/api/hotel-bookings?group=LATER').set(...asUser(alice)).expect(400);
    expect((await t.http.get('/api/hotel-bookings').set(...asUser(bob)).expect(200)).body.total).toBe(0);
  });

  it('paginates my reservations at 10 per page (HTL-20, GEN-05)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const template = await createTemplateBooking(hotel, roomA);
    for (let i = 0; i < 10; i++) await cloneBooking(template, { status: BookingStatus.CONFIRMED, reference: `HB-PG${String(i).padStart(4, '0')}` });

    const first = await t.http.get('/api/hotel-bookings').set(...asUser(alice)).expect(200);
    const second = await t.http.get('/api/hotel-bookings?page=2').set(...asUser(alice)).expect(200);

    expect(first.body).toMatchObject({ page: 1, limit: 10, total: 11, totalPages: 2 });
    expect(first.body.items).toHaveLength(10);
    expect(second.body.items).toHaveLength(1);
    const ids = new Set([...first.body.items, ...second.body.items].map((item: { id: string }) => item.id));
    expect(ids.size).toBe(11);
  });

  it('shows a moderator only their own hotel’s reservations, paginated, and refuses other hotels and airline moderators (HTL-22)', async () => {
    const { hotel, roomA } = await createHotelWithRooms();
    const { hotel: otherHotel, roomA: otherRoom } = await createHotelWithRooms();
    const moderator: AuthUser = { id: new Types.ObjectId().toString(), email: 'mod-own@travel.test', role: Role.HOTEL_MODERATOR, moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotel._id.toString() } };
    const airlineModerator: AuthUser = { id: new Types.ObjectId().toString(), email: 'mod-air@travel.test', role: Role.AIRLINE_MODERATOR, moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: hotel._id.toString() } };
    await users.create({ _id: new Types.ObjectId(alice.id), name: 'Alice Guest', email: alice.email, passwordHash: 'x', role: Role.USER });
    const template = await createTemplateBooking(hotel, roomA);
    for (let i = 0; i < 10; i++) await cloneBooking(template, { status: BookingStatus.CONFIRMED, reference: `HB-MD${String(i).padStart(4, '0')}` });
    await t.http.post('/api/hotel-bookings').set(...asUser(bob)).send(holdBody(otherHotel, [otherRoom])).expect(201);

    const first = await t.http.get(`/api/hotels/${hotel._id}/reservations`).set(...asUser(moderator)).expect(200);
    const second = await t.http.get(`/api/hotels/${hotel._id}/reservations?page=2`).set(...asUser(moderator)).expect(200);
    expect(first.body).toMatchObject({ page: 1, limit: 10, total: 11, totalPages: 2 });
    expect(first.body.items).toHaveLength(10);
    expect(second.body.items).toHaveLength(1);
    for (const item of [...first.body.items, ...second.body.items]) {
      expect(String(item.hotelId)).toBe(hotel._id.toString());
      expect(item).toMatchObject({ userId: alice.id, rooms: [{ adults: 1 }], guestName: 'Alice Guest', id: String(item._id) });
      expect(item).not.toHaveProperty('email');
      expect(item).toHaveProperty('checkIn');
      expect(item).toHaveProperty('checkOut');
      expect(item).toHaveProperty('status');
    }

    await t.http.get(`/api/hotels/${otherHotel._id}/reservations`).set(...asUser(moderator)).expect(403);
    await t.http.get(`/api/hotels/${hotel._id}/reservations`).set(...asUser(airlineModerator)).expect(403);
  });

  async function createTemplateBooking(hotel: HotelDocument, room: RoomDocument): Promise<string> {
    const created = await t.http.post('/api/hotel-bookings').set(...asUser(alice)).send(holdBody(hotel, [room])).expect(201);
    return String(created.body._id ?? created.body.id);
  }

  async function cloneBooking(templateId: string, overrides: Partial<HotelBooking>): Promise<string> {
    const template = await bookings.findById(templateId).lean();
    const { _id, ...rest } = template!;
    void _id;
    const [copy] = await bookings.create([{ ...rest, ...overrides, _id: new Types.ObjectId() }]);
    return copy._id.toString();
  }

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
