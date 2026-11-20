// Owner: Member 5. HTL-04, HTL-05 (availability), HTL-06, HTL-08, A-25, A-45, A-48, A-502, A-503.
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, ProviderType, Role, RoomNightKind } from '../../src/common/enums';
import { HotelBooking } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { RoomNight } from '../../src/hotels/schemas/room-night.schema';
import { Room } from '../../src/hotels/schemas/room.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Hotels: availability, blocks, deactivation, deletion and status view (HTL-04, HTL-05, HTL-06, HTL-08)', () => {
  let t: TestApp;
  let rooms: Model<Room>;
  let nights: Model<RoomNight>;
  let bookings: Model<HotelBooking>;
  let counter = 0;

  const admin = asUser({ id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN });
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@test.com', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@test.com', role: Role.USER };
  const moderatorFor = (hotelId: string) =>
    asUser({
      id: new Types.ObjectId().toString(),
      email: `mod-${hotelId}@test.com`,
      role: Role.HOTEL_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotelId },
    });

  /** A hotel with one room (no ranges unless given) and its moderator, created through the API. */
  async function setup(ranges: [string, string][] = [['2030-01-01', '2030-02-01']]) {
    const hotel = await t.http
      .post('/api/hotels')
      .set(...admin)
      .send({ name: `Avail ${++counter}`, address: '1 St', cityId: 'cairo', countryCode: 'EG', starClass: 3 })
      .expect(201);
    const hotelId = hotel.body._id as string;
    const moderator = moderatorFor(hotelId);
    const room = await t.http
      .post(`/api/hotels/${hotelId}/rooms`)
      .set(...moderator)
      .send({ name: '101', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 80 })
      .expect(201);
    const roomId = room.body._id as string;
    for (const [startDate, endDate] of ranges) {
      await t.http
        .post(`/api/hotels/${hotelId}/rooms/${roomId}/availability`)
        .set(...moderator)
        .send({ startDate, endDate })
        .expect(201);
    }
    const base = `/api/hotels/${hotelId}/rooms/${roomId}`;
    return { hotelId, roomId, moderator, base };
  }

  /** A Pending Payment hold through Member 6's endpoint. */
  async function hold(hotelId: string, roomId: string, checkIn: string, checkOut: string, who: AuthUser = alice) {
    return t.http
      .post('/api/hotel-bookings')
      .set(...asUser(who))
      .send({ hotelId, checkIn, checkOut, rooms: [{ roomId, adults: 1, childrenAges: [] }] });
  }

  /** What Member 6's payment webhook does on success (contract §3 "Confirm"). */
  async function confirm(bookingId: string, reference: string) {
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.CONFIRMED, reference } });
    await nights.updateMany(
      { bookingId: new Types.ObjectId(bookingId) },
      { $set: { kind: RoomNightKind.BOOKED }, $unset: { expiresAt: 1 } },
    );
  }

  /** Makes a hold look expired (the job hasn't run yet). */
  async function expire(bookingId: string) {
    const past = new Date(Date.now() - 60_000);
    await bookings.updateOne({ _id: bookingId }, { $set: { expiresAt: past } });
    await nights.updateMany({ bookingId: new Types.ObjectId(bookingId) }, { $set: { expiresAt: past } });
  }

  const idOf = (res: { body: { _id?: string; id?: string } }) => (res.body._id ?? res.body.id) as string;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    rooms = t.app.get(getModelToken(Room.name));
    nights = t.app.get(getModelToken(RoomNight.name));
    bookings = t.app.get(getModelToken(HotelBooking.name));
    await Promise.all([rooms.init(), nights.init(), bookings.init(), t.connection.model('Hotel').init()]);
    await t.connection.model('Country').create({ _id: 'EG', code: 'EG', name: 'Egypt', currency: 'EGP' });
    await t.connection
      .model('City')
      .create({ _id: 'cairo', cityId: 'cairo', name: 'Cairo', countryCode: 'EG', timezone: 'Africa/Cairo' });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('POST .../rooms/:roomId/availability (HTL-04)', () => {
    it('adds a bookable range, returned as calendar dates', async () => {
      const { base, moderator } = await setup([]);
      const res = await t.http
        .post(`${base}/availability`)
        .set(...moderator)
        .send({ startDate: '2030-03-01', endDate: '2030-03-10' })
        .expect(201);
      expect(res.body.availabilityRanges).toEqual([
        { _id: expect.any(String), startDate: '2030-03-01', endDate: '2030-03-10' },
      ]);
    });

    it('rejects a range that overlaps another one (409 RANGE_OVERLAP), even by one night', async () => {
      const { base, moderator } = await setup([['2030-03-01', '2030-03-10']]);
      const res = await t.http
        .post(`${base}/availability`)
        .set(...moderator)
        .send({ startDate: '2030-03-09', endDate: '2030-03-12' })
        .expect(409);
      expect(res.body.code).toBe('RANGE_OVERLAP');
      await t.http
        .post(`${base}/availability`)
        .set(...moderator)
        .send({ startDate: '2030-02-20', endDate: '2030-04-01' })
        .expect(409);
    });

    it('merges a range that touches another one (A-502), so a stay across both is bookable', async () => {
      const { hotelId, roomId, base, moderator } = await setup([['2030-03-01', '2030-03-10']]);
      const res = await t.http
        .post(`${base}/availability`)
        .set(...moderator)
        .send({ startDate: '2030-03-10', endDate: '2030-03-20' })
        .expect(201);
      expect(res.body.availabilityRanges).toEqual([
        { _id: expect.any(String), startDate: '2030-03-01', endDate: '2030-03-20' },
      ]);
      await hold(hotelId, roomId, '2030-03-08', '2030-03-12').then((r) => expect(r.status).toBe(201));
    });

    it('validates the dates: format, real dates, end after start (400)', async () => {
      const { base, moderator } = await setup([]);
      const send = (body: Record<string, unknown>) =>
        t.http
          .post(`${base}/availability`)
          .set(...moderator)
          .send(body);
      expect((await send({ startDate: '2030-03-10', endDate: '2030-03-10' }).expect(400)).body.code).toBe(
        'INVALID_DATE_RANGE',
      );
      await send({ startDate: '2030-03-10', endDate: '2030-03-01' }).expect(400);
      expect((await send({ startDate: '2030-02-30', endDate: '2030-03-05' }).expect(400)).body.code).toBe(
        'INVALID_DATE',
      );
      await send({ startDate: '03/01/2030', endDate: '2030-03-05' }).expect(400);
      await send({ startDate: '2030-03-01' }).expect(400);
    });

    it('two parallel overlapping ranges: exactly one is saved', async () => {
      const { roomId, base, moderator } = await setup([]);
      const results = await Promise.all([
        t.http
          .post(`${base}/availability`)
          .set(...moderator)
          .send({ startDate: '2030-05-01', endDate: '2030-05-10' }),
        t.http
          .post(`${base}/availability`)
          .set(...moderator)
          .send({ startDate: '2030-05-05', endDate: '2030-05-15' }),
        t.http
          .post(`${base}/availability`)
          .set(...moderator)
          .send({ startDate: '2030-05-08', endDate: '2030-05-20' }),
      ]);
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect((await rooms.findById(roomId).lean())!.availabilityRanges).toHaveLength(1);
    });

    it('only the assigned moderator; a room of another hotel is 404', async () => {
      const a = await setup([]);
      const b = await setup([]);
      const body = { startDate: '2030-03-01', endDate: '2030-03-05' };
      await t.http
        .post(`${a.base}/availability`)
        .set(...b.moderator)
        .send(body)
        .expect(403);
      await t.http
        .post(`${a.base}/availability`)
        .set(...admin)
        .send(body)
        .expect(403);
      const res = await t.http
        .post(`/api/hotels/${b.hotelId}/rooms/${a.roomId}/availability`)
        .set(...b.moderator)
        .send(body)
        .expect(404);
      expect(res.body.code).toBe('ROOM_NOT_FOUND');
    });
  });

  describe('PATCH .../rooms/:roomId/availability: UPDATE_RANGE and REMOVE_RANGE (HTL-05)', () => {
    const rangeOf = async (roomId: string) => String((await rooms.findById(roomId).lean())!.availabilityRanges[0]._id);

    it('extends and shrinks a range when no reservation is affected', async () => {
      const { roomId, base, moderator } = await setup();
      const rangeId = await rangeOf(roomId);
      const res = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UPDATE_RANGE', rangeId, startDate: '2029-12-20', endDate: '2030-01-15' })
        .expect(200);
      expect(res.body.availabilityRanges).toEqual([{ _id: rangeId, startDate: '2029-12-20', endDate: '2030-01-15' }]);
    });

    it("can't shrink away nights held by a Pending Payment reservation or booked by a Confirmed one (409)", async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const rangeId = await rangeOf(roomId);
      const held = await hold(hotelId, roomId, '2030-01-20', '2030-01-22');
      expect(held.status).toBe(201);
      const res = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UPDATE_RANGE', rangeId, startDate: '2030-01-01', endDate: '2030-01-21' })
        .expect(409);
      expect(res.body.code).toBe('RANGE_HAS_RESERVATIONS');
      expect(res.body.message).toContain('2030-01-21');
      await confirm(idOf(held), 'HB-TEST01');
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'REMOVE_RANGE', rangeId })
        .expect(409);
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UPDATE_RANGE', rangeId, startDate: '2030-01-21', endDate: '2030-02-01' })
        .expect(409);
      // Shrinking only the free part is fine.
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UPDATE_RANGE', rangeId, startDate: '2030-01-15', endDate: '2030-01-25' })
        .expect(200);
    });

    it('an expired hold does not block removing the range', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-05', '2030-01-07');
      await expire(idOf(held));
      const res = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'REMOVE_RANGE', rangeId: await rangeOf(roomId) })
        .expect(200);
      expect(res.body.availabilityRanges).toEqual([]);
    });

    it('rejects new dates that overlap another range, an unknown range and missing fields', async () => {
      const { roomId, base, moderator } = await setup([
        ['2030-01-01', '2030-01-10'],
        ['2030-02-01', '2030-02-10'],
      ]);
      const rangeId = await rangeOf(roomId);
      const overlap = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UPDATE_RANGE', rangeId, startDate: '2030-01-01', endDate: '2030-02-05' })
        .expect(409);
      expect(overlap.body.code).toBe('RANGE_OVERLAP');
      const unknown = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'REMOVE_RANGE', rangeId: new Types.ObjectId().toString() })
        .expect(404);
      expect(unknown.body.code).toBe('RANGE_NOT_FOUND');
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'REMOVE_RANGE' })
        .expect(400);
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UPDATE_RANGE', rangeId })
        .expect(400);
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'DESTROY' })
        .expect(400);
    });
  });

  describe('PATCH .../rooms/:roomId/availability: BLOCK and UNBLOCK (HTL-06)', () => {
    it('blocks free nights, which then cannot be booked, and unblocks them', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const res = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2030-01-10', endDate: '2030-01-13' })
        .expect(200);
      expect(res.body).toEqual({
        blockId: expect.any(String),
        startDate: '2030-01-10',
        endDate: '2030-01-13',
        nights: 3,
      });
      expect(
        await nights.countDocuments({ blockId: new Types.ObjectId(res.body.blockId), kind: RoomNightKind.BLOCKED }),
      ).toBe(3);
      expect((await hold(hotelId, roomId, '2030-01-12', '2030-01-14')).status).toBe(409);

      const un = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UNBLOCK', blockId: res.body.blockId })
        .expect(200);
      expect(un.body.nightsReleased).toBe(3);
      expect((await hold(hotelId, roomId, '2030-01-12', '2030-01-14')).status).toBe(201);
      const again = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UNBLOCK', blockId: res.body.blockId })
        .expect(404);
      expect(again.body.code).toBe('BLOCK_NOT_FOUND');
    });

    it('is refused if it overlaps a Pending Payment or Confirmed reservation or another block, and blocks nothing then (409)', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-10', '2030-01-12');
      const block = (startDate: string, endDate: string) =>
        t.http
          .patch(`${base}/availability`)
          .set(...moderator)
          .send({ action: 'BLOCK', startDate, endDate });
      const res = await block('2030-01-08', '2030-01-11').expect(409);
      expect(res.body.code).toBe('DATES_NOT_FREE');
      expect(await nights.countDocuments({ roomId: new Types.ObjectId(roomId), kind: RoomNightKind.BLOCKED })).toBe(0);
      await confirm(idOf(held), 'HB-TEST02');
      await block('2030-01-11', '2030-01-15').expect(409);
      await block('2030-01-20', '2030-01-22').expect(200);
      await block('2030-01-21', '2030-01-23').expect(409);
    });

    it("an expired hold doesn't stop a block: its nights are freed first", async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-10', '2030-01-12');
      await expire(idOf(held));
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2030-01-10', endDate: '2030-01-12' })
        .expect(200);
      expect(await nights.countDocuments({ bookingId: new Types.ObjectId(idOf(held)) })).toBe(0);
    });

    it('rejects a block in the past (in the hotel time zone), a too-long block and a malformed blockId (400)', async () => {
      const { base, moderator } = await setup();
      const past = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2020-01-01', endDate: '2020-01-03' })
        .expect(400);
      expect(past.body.code).toBe('DATE_IN_PAST');
      const long = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2030-01-01', endDate: '2031-06-01' })
        .expect(400);
      expect(long.body.code).toBe('RANGE_TOO_LONG');
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'UNBLOCK', blockId: 'x' })
        .expect(400);
    });

    it('concurrency: 5 parallel blocks of the same nights, exactly one succeeds', async () => {
      const { roomId, base, moderator } = await setup();
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          t.http
            .patch(`${base}/availability`)
            .set(...moderator)
            .send({ action: 'BLOCK', startDate: '2030-01-15', endDate: '2030-01-18' }),
        ),
      );
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect(await nights.countDocuments({ roomId: new Types.ObjectId(roomId) })).toBe(3);
    });

    it('concurrency: a block and two holds racing for the same night, exactly one wins', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const results = await Promise.all([
        t.http
          .patch(`${base}/availability`)
          .set(...moderator)
          .send({ action: 'BLOCK', startDate: '2030-01-20', endDate: '2030-01-22' }),
        hold(hotelId, roomId, '2030-01-21', '2030-01-23', alice),
        hold(hotelId, roomId, '2030-01-21', '2030-01-22', bob),
      ]);
      expect(results.filter((r) => r.status === 200 || r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(2);
      const claimed = await nights
        .find({ roomId: new Types.ObjectId(roomId), date: new Date('2030-01-21T00:00:00Z') })
        .lean();
      expect(claimed).toHaveLength(1);
    });
  });

  describe('PATCH .../rooms/:roomId isActive (HTL-06 deactivate)', () => {
    it('is refused while the room has an upcoming Pending Payment or Confirmed reservation (409)', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-10', '2030-01-12');
      const res = await t.http
        .patch(base)
        .set(...moderator)
        .send({ isActive: false })
        .expect(409);
      expect(res.body.code).toBe('ROOM_HAS_RESERVATIONS');
      await confirm(idOf(held), 'HB-TEST03');
      await t.http
        .patch(base)
        .set(...moderator)
        .send({ isActive: false })
        .expect(409);
      expect((await rooms.findById(roomId).lean())!.isActive).toBe(true);
    });

    it('works when no reservation is upcoming (an expired hold does not count); the room then cannot be booked, and can be reactivated', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-10', '2030-01-12');
      await expire(idOf(held));
      const off = await t.http
        .patch(base)
        .set(...moderator)
        .send({ isActive: false })
        .expect(200);
      expect(off.body.isActive).toBe(false);
      expect((await hold(hotelId, roomId, '2030-01-15', '2030-01-16')).status).toBe(404);
      const page = await t.http.get(`/api/hotels/${hotelId}`).expect(200);
      expect(page.body.rooms).toHaveLength(0);
      const on = await t.http
        .patch(base)
        .set(...moderator)
        .send({ isActive: true })
        .expect(200);
      expect(on.body.isActive).toBe(true);
      expect((await hold(hotelId, roomId, '2030-01-15', '2030-01-16')).status).toBe(201);
    });

    it('a past Confirmed stay does not stop deactivation', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-10', '2030-01-12');
      await confirm(idOf(held), 'HB-TEST04');
      // Move the stay into the past, as if it had already happened.
      for (const night of await nights.find({ bookingId: new Types.ObjectId(idOf(held)) }).lean()) {
        await nights.updateOne(
          { _id: night._id },
          { $set: { date: new Date(night.date.getTime() - 3650 * 86_400_000) } },
        );
      }
      await t.http
        .patch(base)
        .set(...moderator)
        .send({ isActive: false })
        .expect(200);
    });

    /** Runs `between` just before the deactivation's first save, i.e. right after its reservation check found nothing. */
    function beforeFirstSave(between: () => Promise<void>) {
      const original = rooms.findOneAndUpdate.bind(rooms) as (...args: unknown[]) => unknown;
      return jest
        .spyOn(rooms, 'findOneAndUpdate')
        .mockImplementationOnce(((...args: unknown[]) => between().then(() => original(...args))) as never);
    }

    it('concurrency: a hold that lands between the check and the save makes it re-check and refuse (409)', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      let holdStatus = 0;
      // A hold claims the nights and bumps the room's version, as Member 6's hold does inside its transaction.
      const spy = beforeFirstSave(async () => {
        holdStatus = (await hold(hotelId, roomId, '2030-01-10', '2030-01-12')).status;
        await rooms.updateOne({ _id: roomId }, { $inc: { __v: 1 } });
      });
      try {
        const res = await t.http
          .patch(base)
          .set(...moderator)
          .send({ isActive: false })
          .expect(409);
        expect(res.body.code).toBe('ROOM_HAS_RESERVATIONS');
      } finally {
        spy.mockRestore();
      }
      expect(holdStatus).toBe(201);
      expect((await rooms.findById(roomId).lean())!.isActive).toBe(true);
    });

    it('concurrency: if the room only changed in between (no reservation), it re-checks and deactivates', async () => {
      const { roomId, base, moderator } = await setup();
      const spy = beforeFirstSave(async () => {
        await rooms.updateOne({ _id: roomId }, { $inc: { __v: 1 } });
      });
      try {
        const res = await t.http
          .patch(base)
          .set(...moderator)
          .send({ isActive: false })
          .expect(200);
        expect(res.body.isActive).toBe(false);
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('DELETE .../rooms/:roomId (HTL-06, A-25)', () => {
    it('deletes a room that was never reserved, with its blocks (204)', async () => {
      const { roomId, base, moderator } = await setup();
      await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2030-01-10', endDate: '2030-01-12' })
        .expect(200);
      await t.http
        .delete(base)
        .set(...moderator)
        .expect(204);
      expect(await rooms.exists({ _id: roomId })).toBeNull();
      expect(await nights.countDocuments({ roomId: new Types.ObjectId(roomId) })).toBe(0);
      const again = await t.http
        .delete(base)
        .set(...moderator)
        .expect(404);
      expect(again.body.code).toBe('ROOM_NOT_FOUND');
    });

    it('refuses a room that was ever part of a reservation, even an expired one (409)', async () => {
      const { hotelId, roomId, base, moderator } = await setup();
      const held = await hold(hotelId, roomId, '2030-01-10', '2030-01-12');
      await expire(idOf(held));
      await bookings.updateOne({ _id: idOf(held) }, { $set: { status: BookingStatus.EXPIRED } });
      await nights.deleteMany({ bookingId: new Types.ObjectId(idOf(held)) });
      const res = await t.http
        .delete(base)
        .set(...moderator)
        .expect(409);
      expect(res.body.code).toBe('ROOM_HAS_BEEN_RESERVED');
      expect(await rooms.exists({ _id: roomId })).not.toBeNull();
    });

    it('only the assigned moderator; another hotel room is 404', async () => {
      const a = await setup();
      const b = await setup();
      await t.http
        .delete(a.base)
        .set(...b.moderator)
        .expect(403);
      await t.http
        .delete(a.base)
        .set(...admin)
        .expect(403);
      await t.http
        .delete(`/api/hotels/${b.hotelId}/rooms/${a.roomId}`)
        .set(...b.moderator)
        .expect(404);
    });
  });

  describe('GET /api/hotels/:id/availability (HTL-08, A-48)', () => {
    it('shows each night as AVAILABLE, BOOKED (reference or hold), or BLOCKED (BLOCKED_RANGE or NOT_OPEN)', async () => {
      const { hotelId, roomId, base, moderator } = await setup([['2030-01-02', '2030-01-10']]);
      const confirmed = await hold(hotelId, roomId, '2030-01-02', '2030-01-03');
      await confirm(idOf(confirmed), 'HB-REF123');
      const pending = await hold(hotelId, roomId, '2030-01-03', '2030-01-04', bob);
      const expired = await hold(hotelId, roomId, '2030-01-04', '2030-01-05');
      await expire(idOf(expired));
      const block = await t.http
        .patch(`${base}/availability`)
        .set(...moderator)
        .send({ action: 'BLOCK', startDate: '2030-01-05', endDate: '2030-01-06' })
        .expect(200);

      const res = await t.http
        .get(`/api/hotels/${hotelId}/availability?from=2030-01-01&to=2030-01-07`)
        .set(...moderator)
        .expect(200);
      expect(res.body.from).toBe('2030-01-01');
      expect(res.body.rooms).toHaveLength(1);
      expect(res.body.rooms[0]).toMatchObject({ roomId, name: '101', isActive: true });
      expect(res.body.rooms[0].nights).toEqual([
        { date: '2030-01-01', status: 'BLOCKED', reason: 'NOT_OPEN' },
        {
          date: '2030-01-02',
          status: 'BOOKED',
          reference: 'HB-REF123',
          bookingId: idOf(confirmed),
          bookingStatus: 'CONFIRMED',
        },
        { date: '2030-01-03', status: 'BOOKED', bookingId: idOf(pending), bookingStatus: 'PENDING_PAYMENT' },
        { date: '2030-01-04', status: 'AVAILABLE' },
        { date: '2030-01-05', status: 'BLOCKED', reason: 'BLOCKED_RANGE', blockId: block.body.blockId },
        { date: '2030-01-06', status: 'AVAILABLE' },
      ]);
    });

    it('includes deactivated rooms and can be narrowed to one room', async () => {
      const { hotelId, roomId, moderator } = await setup();
      const second = await t.http
        .post(`/api/hotels/${hotelId}/rooms`)
        .set(...moderator)
        .send({ name: '102', type: 'Single', beds: 1, maxOccupancy: 1, pricePerNight: 50 })
        .expect(201);
      await t.http
        .patch(`/api/hotels/${hotelId}/rooms/${second.body._id}`)
        .set(...moderator)
        .send({ isActive: false })
        .expect(200);
      const all = await t.http
        .get(`/api/hotels/${hotelId}/availability?from=2030-01-01&to=2030-01-03`)
        .set(...moderator)
        .expect(200);
      expect(all.body.rooms.map((r: { name: string; isActive: boolean }) => [r.name, r.isActive])).toEqual([
        ['101', true],
        ['102', false],
      ]);
      const one = await t.http
        .get(`/api/hotels/${hotelId}/availability?from=2030-01-01&to=2030-01-03&roomId=${roomId}`)
        .set(...moderator)
        .expect(200);
      expect(one.body.rooms).toHaveLength(1);
      await t.http
        .get(`/api/hotels/${hotelId}/availability?from=2030-01-01&to=2030-01-03&roomId=${new Types.ObjectId()}`)
        .set(...moderator)
        .expect(404);
    });

    it('validates the range (to after from, at most 62 nights) and restricts access to the assigned moderator', async () => {
      const { hotelId, moderator } = await setup();
      const url = (q: string) => `/api/hotels/${hotelId}/availability?${q}`;
      expect(
        (
          await t.http
            .get(url('from=2030-01-01&to=2030-03-05'))
            .set(...moderator)
            .expect(400)
        ).body.code,
      ).toBe('RANGE_TOO_LONG');
      await t.http
        .get(url('from=2030-01-01&to=2030-03-04'))
        .set(...moderator)
        .expect(200);
      await t.http
        .get(url('from=2030-01-05&to=2030-01-05'))
        .set(...moderator)
        .expect(400);
      await t.http
        .get(url('from=2030-01-05'))
        .set(...moderator)
        .expect(400);
      await t.http
        .get(url('from=2030-01-01&to=2030-01-03'))
        .set(...moderatorFor(new Types.ObjectId().toString()))
        .expect(403);
      await t.http
        .get(url('from=2030-01-01&to=2030-01-03'))
        .set(...admin)
        .expect(403);
      await t.http
        .get(url('from=2030-01-01&to=2030-01-03'))
        .set(...asUser(alice))
        .expect(403);
      await t.http.get(url('from=2030-01-01&to=2030-01-03')).expect(401);
    });
  });
});
