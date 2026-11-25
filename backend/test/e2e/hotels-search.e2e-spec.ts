// Owner: Member 5. HTL-11, HTL-12, HTL-15, HTL-02 (available rooms), ITN-25, HTL-01 (hotel list), GEN-05, A-02, A-24,
// A-26, A-502, A-504, A-506.
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { Role, RoomNightKind } from '../../src/common/enums';
import { todayIn } from '../../src/common/time';
import { AvailabilityService } from '../../src/hotels/availability.service';
import { Hotel } from '../../src/hotels/schemas/hotel.schema';
import { RoomNight } from '../../src/hotels/schemas/room-night.schema';
import { Room } from '../../src/hotels/schemas/room.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const OPEN = [{ startDate: d('2020-01-01'), endDate: d('2036-01-01') }];

interface RoomSpec {
  occ: number;
  price: number;
  name?: string;
  isActive?: boolean;
  ranges?: { startDate: Date; endDate: Date }[];
}

describe('Hotels: search, available rooms and itinerary hotels (HTL-11, HTL-12, HTL-15, HTL-02, ITN-25)', () => {
  let t: TestApp;
  let hotels: Model<Hotel>;
  let rooms: Model<Room>;
  let nights: Model<RoomNight>;
  let cityCounter = 0;

  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@test.com', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@test.com', role: Role.USER };
  const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN };

  /** A fresh city in Egypt, so each test searches only its own hotels. */
  async function makeCity(timezone = 'Africa/Cairo', countryCode = 'EG') {
    const id = `city${++cityCounter}`;
    await t.connection
      .model('City')
      .create({ _id: id, cityId: id, name: `City ${cityCounter}`, countryCode, timezone });
    return id;
  }

  async function makeHotel(cityId: string, specs: RoomSpec[], extra: Partial<Hotel> = {}, countryCode = 'EG') {
    const hotel = await hotels.create({
      name: `Hotel in ${cityId} ${Math.random().toString(36).slice(2, 6)}`,
      address: '1 St',
      cityId,
      countryCode,
      starClass: 3,
      ...extra,
    });
    const created = await rooms.insertMany(
      specs.map((s, i) => ({
        hotelId: hotel._id,
        name: s.name ?? `R${i + 1}`,
        type: 'Double',
        beds: 1,
        maxOccupancy: s.occ,
        pricePerNight: s.price,
        isActive: s.isActive ?? true,
        availabilityRanges: s.ranges ?? OPEN,
      })),
    );
    return { hotelId: String(hotel._id), roomIds: created.map((r) => String(r._id)) };
  }

  async function claim(hotelId: string, roomId: string, date: string, kind: RoomNightKind, expiresAt?: Date) {
    await nights.create({
      hotelId: new Types.ObjectId(hotelId),
      roomId: new Types.ObjectId(roomId),
      date: d(date),
      kind,
      ...(kind === RoomNightKind.BLOCKED ? { blockId: new Types.ObjectId() } : { bookingId: new Types.ObjectId() }),
      ...(expiresAt ? { expiresAt } : {}),
    });
  }

  const search = (q: string) => t.http.get(`/api/hotels/search?${q}`);
  const stay = 'checkIn=2030-03-10&checkOut=2030-03-13';

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    hotels = t.app.get(getModelToken(Hotel.name));
    rooms = t.app.get(getModelToken(Room.name));
    nights = t.app.get(getModelToken(RoomNight.name));
    await Promise.all([hotels.init(), rooms.init(), nights.init()]);
    await t.connection.model('Country').insertMany([
      { _id: 'EG', code: 'EG', name: 'Egypt', currency: 'EGP' },
      { _id: 'FR', code: 'FR', name: 'France', currency: 'EUR' },
      { _id: 'ZZ', code: 'ZZ', name: 'Two Zones', currency: 'USD' },
      { _id: 'YY', code: 'YY', name: 'No Cities', currency: 'USD' },
    ]);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('GET /api/hotels/search (HTL-11)', () => {
    it('lists a hotel with free rooms for the stay, with the cheapest qualifying price, without login', async () => {
      const city = await makeCity();
      const { hotelId } = await makeHotel(city, [
        { occ: 2, price: 100 },
        { occ: 4, price: 200 },
      ]);
      const res = await search(`cityId=${city}&${stay}&guests=2`).expect(200);
      expect(res.body).toMatchObject({ page: 1, limit: 10, total: 1, totalPages: 1 });
      expect(res.body.items[0]).toMatchObject({
        _id: hotelId,
        cityId: city,
        countryCode: 'EG',
        pricePerNight: 100,
        nights: 3,
        freeRooms: 2,
        currency: 'USD',
        ratingAvg: null,
        imageUrl: null,
      });
      await search(`cityId=${city}&${stay}&guests=2`)
        .set(...asUser(alice))
        .expect(200);
    });

    it('needs `rooms` free rooms whose largest occupancies cover the guests (A-26); rooms defaults to 1', async () => {
      const city = await makeCity();
      await makeHotel(city, [
        { occ: 2, price: 100 },
        { occ: 4, price: 200 },
      ]);
      const total = async (q: string) => (await search(`cityId=${city}&${stay}&${q}`).expect(200)).body.total;
      expect(await total('guests=4')).toBe(1);
      expect(await total('guests=5')).toBe(0);
      expect(await total('guests=5&rooms=2')).toBe(1);
      expect(await total('guests=6&rooms=2')).toBe(1);
      expect(await total('guests=7&rooms=2')).toBe(0);
      expect(await total('guests=3&rooms=3')).toBe(0);
    });

    it('uses the N largest rooms, not the total capacity: three single rooms cannot host 3 guests in 2 rooms', async () => {
      const city = await makeCity();
      await makeHotel(city, [
        { occ: 1, price: 50 },
        { occ: 1, price: 50 },
        { occ: 1, price: 50 },
      ]);
      expect((await search(`cityId=${city}&${stay}&guests=3&rooms=2`).expect(200)).body.total).toBe(0);
      expect((await search(`cityId=${city}&${stay}&guests=3&rooms=3`).expect(200)).body.total).toBe(1);
    });

    it('leaves out deactivated hotels, deactivated rooms, rooms without availability and rooms not open for the whole stay', async () => {
      const city = await makeCity();
      await makeHotel(city, [{ occ: 2, price: 100 }], { isActive: false });
      await makeHotel(city, [{ occ: 2, price: 100, isActive: false }]);
      await makeHotel(city, [{ occ: 2, price: 100, ranges: [] }]);
      await makeHotel(city, [
        { occ: 2, price: 100, ranges: [{ startDate: d('2030-03-01'), endDate: d('2030-03-12') }] },
      ]);
      const ok = await makeHotel(city, [
        { occ: 2, price: 100, ranges: [{ startDate: d('2030-03-10'), endDate: d('2030-03-13') }] },
      ]);
      const res = await search(`cityId=${city}&${stay}&guests=1`).expect(200);
      expect(res.body.items.map((h: { _id: string }) => h._id)).toEqual([ok.hotelId]);
    });

    it('a booked, blocked or unexpired held night makes the room unavailable; an expired hold does not', async () => {
      const city = await makeCity();
      const booked = await makeHotel(city, [{ occ: 2, price: 100 }]);
      await claim(booked.hotelId, booked.roomIds[0], '2030-03-12', RoomNightKind.BOOKED);
      const blocked = await makeHotel(city, [{ occ: 2, price: 100 }]);
      await claim(blocked.hotelId, blocked.roomIds[0], '2030-03-10', RoomNightKind.BLOCKED);
      const held = await makeHotel(city, [{ occ: 2, price: 100 }]);
      await claim(held.hotelId, held.roomIds[0], '2030-03-11', RoomNightKind.HELD, new Date(Date.now() + 600_000));
      const expired = await makeHotel(city, [{ occ: 2, price: 100 }]);
      await claim(expired.hotelId, expired.roomIds[0], '2030-03-11', RoomNightKind.HELD, new Date(Date.now() - 1000));
      const afterStay = await makeHotel(city, [{ occ: 2, price: 100 }]);
      await claim(afterStay.hotelId, afterStay.roomIds[0], '2030-03-13', RoomNightKind.BOOKED); // check-out day is free
      const res = await search(`cityId=${city}&${stay}&guests=1`).expect(200);
      expect(res.body.items.map((h: { _id: string }) => h._id).sort()).toEqual(
        [expired.hotelId, afterStay.hotelId].sort(),
      );
    });

    it('searches by country across its cities, and not other countries', async () => {
      const a = await makeCity();
      const b = await makeCity();
      const fr = await makeCity('Europe/Paris', 'FR');
      const h1 = await makeHotel(a, [{ occ: 2, price: 100 }]);
      const h2 = await makeHotel(b, [{ occ: 2, price: 100 }]);
      await makeHotel(fr, [{ occ: 2, price: 100 }], {}, 'FR');
      const res = await search(`countryCode=eg&${stay}&guests=1&limit=50`).expect(200);
      const ids = res.body.items.map((h: { _id: string }) => h._id);
      expect(ids).toEqual(expect.arrayContaining([h1.hotelId, h2.hotelId]));
      expect(res.body.items.every((h: { countryCode: string }) => h.countryCode === 'EG')).toBe(true);
      expect((await search(`countryCode=YY&${stay}&guests=1`).expect(200)).body.total).toBe(0);
    });

    it("check-in can't be before today in the hotel city's time zone (A-02)", async () => {
      // Kiritimati (UTC+14) is always one or two calendar days ahead of Pago Pago (UTC-11).
      const ahead = await makeCity('Pacific/Kiritimati', 'ZZ');
      const behind = await makeCity('Pacific/Pago_Pago', 'ZZ');
      const hAhead = await makeHotel(ahead, [{ occ: 2, price: 100 }], {}, 'ZZ');
      const hBehind = await makeHotel(behind, [{ occ: 2, price: 100 }], {}, 'ZZ');
      const checkIn = todayIn('Pacific/Pago_Pago');
      const checkOut = new Date(Date.parse(`${todayIn('Pacific/Kiritimati')}T00:00:00Z`) + 2 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const dates = `checkIn=${checkIn}&checkOut=${checkOut}&guests=1`;
      const past = await search(`cityId=${ahead}&${dates}`).expect(400);
      expect(past.body.code).toBe('CHECK_IN_IN_PAST');
      expect((await search(`cityId=${behind}&${dates}`).expect(200)).body.items[0]._id).toBe(hBehind.hotelId);
      const country = await search(`countryCode=ZZ&${dates}`).expect(200);
      expect(country.body.items.map((h: { _id: string }) => h._id)).toEqual([hBehind.hotelId]);
      expect(country.body.items.map((h: { _id: string }) => h._id)).not.toContain(hAhead.hotelId);
      expect(
        (await search(`countryCode=ZZ&checkIn=2020-01-01&checkOut=2020-01-03&guests=1`).expect(400)).body.code,
      ).toBe('CHECK_IN_IN_PAST');
    });

    it('validates the query (400)', async () => {
      const city = await makeCity();
      const code = async (q: string) => (await search(q).expect(400)).body.code;
      expect(await code(`cityId=${city}&checkIn=2030-03-10&checkOut=2030-03-10&guests=1`)).toBe('INVALID_DATE_RANGE');
      expect(await code(`cityId=${city}&checkIn=2030-03-10&checkOut=2030-03-09&guests=1`)).toBe('INVALID_DATE_RANGE');
      expect(await code(`cityId=${city}&countryCode=EG&${stay}&guests=1`)).toBe('ONE_LOCATION_ONLY');
      expect(await code(`${stay}&guests=1`)).toBe('VALIDATION_FAILED');
      expect(await code(`cityId=atlantis&${stay}&guests=1`)).toBe('INVALID_LOCATION');
      expect(await code(`countryCode=QQ&${stay}&guests=1`)).toBe('INVALID_LOCATION');
      expect(await code(`cityId=${city}&${stay}&guests=0`)).toBe('VALIDATION_FAILED');
      expect(await code(`cityId=${city}&${stay}`)).toBe('VALIDATION_FAILED');
      expect(await code(`cityId=${city}&${stay}&guests=1&rooms=0`)).toBe('VALIDATION_FAILED');
      expect(await code(`cityId=${city}&${stay}&guests=1&rooms=2`)).toBe('TOO_FEW_GUESTS');
      expect(await code(`cityId=${city}&checkIn=2030-02-30&checkOut=2030-03-02&guests=1`)).toBe('INVALID_DATE');
      expect(await code(`cityId=${city}&checkIn=10-03-2030&checkOut=2030-03-12&guests=1`)).toBe('VALIDATION_FAILED');
    });
  });

  describe('GET /api/hotels/search filters and sort (HTL-12)', () => {
    async function threeHotels() {
      const city = await makeCity();
      const cheap = await makeHotel(city, [{ occ: 2, price: 100 }], { ratingAvg: 3, ratingCount: 2 });
      const mid = await makeHotel(city, [{ occ: 2, price: 150 }], { ratingAvg: 4.5, ratingCount: 10 });
      const dear = await makeHotel(city, [{ occ: 2, price: 200 }]);
      return { city, cheap: cheap.hotelId, mid: mid.hotelId, dear: dear.hotelId };
    }
    const ids = (res: { body: { items: { _id: string }[] } }) => res.body.items.map((h) => h._id);

    it('filters by an inclusive min and max price per night', async () => {
      const h = await threeHotels();
      const base = `cityId=${h.city}&${stay}&guests=1`;
      expect(ids(await search(`${base}&minPrice=150&maxPrice=200`).expect(200))).toEqual([h.mid, h.dear]);
      expect(ids(await search(`${base}&minPrice=100.01`).expect(200))).toEqual([h.mid, h.dear]);
      expect(ids(await search(`${base}&maxPrice=100`).expect(200))).toEqual([h.cheap]);
      expect((await search(`${base}&minPrice=300&maxPrice=200`).expect(400)).body.code).toBe('INVALID_PRICE_RANGE');
      await search(`${base}&minPrice=-1`).expect(400);
    });

    it('the price is that of the cheapest room that can be part of a fitting combination (A-504)', async () => {
      const city = await makeCity();
      await makeHotel(city, [
        { occ: 2, price: 50 },
        { occ: 4, price: 120 },
      ]);
      const one = await search(`cityId=${city}&${stay}&guests=3`).expect(200);
      expect(one.body.items[0].pricePerNight).toBe(120); // the 50 room is too small on its own
      const two = await search(`cityId=${city}&${stay}&guests=5&rooms=2`).expect(200);
      expect(two.body.items[0].pricePerNight).toBe(50); // 2 + 4 fits 5
      expect((await search(`cityId=${city}&${stay}&guests=3&maxPrice=100`).expect(200)).body.total).toBe(0);
    });

    it('filters by minimum average rating and excludes unrated hotels when set', async () => {
      const h = await threeHotels();
      const base = `cityId=${h.city}&${stay}&guests=1`;
      expect(ids(await search(`${base}&minRating=3`).expect(200)).sort()).toEqual([h.cheap, h.mid].sort());
      expect(ids(await search(`${base}&minRating=4`).expect(200))).toEqual([h.mid]);
      expect(ids(await search(`${base}&minRating=1`).expect(200))).not.toContain(h.dear);
      await search(`${base}&minRating=0`).expect(400);
      await search(`${base}&minRating=6`).expect(400);
    });

    it('sorts by price (default, cheapest first), -price, rating and -rating (unrated last)', async () => {
      const h = await threeHotels();
      const base = `cityId=${h.city}&${stay}&guests=1`;
      expect(ids(await search(base).expect(200))).toEqual([h.cheap, h.mid, h.dear]);
      expect(ids(await search(`${base}&sort=-price`).expect(200))).toEqual([h.dear, h.mid, h.cheap]);
      expect(ids(await search(`${base}&sort=-rating`).expect(200))).toEqual([h.mid, h.cheap, h.dear]);
      expect(ids(await search(`${base}&sort=rating`).expect(200))).toEqual([h.cheap, h.mid, h.dear]);
      expect((await search(`${base}&sort=name`).expect(400)).body.code).toBe('INVALID_SORT');
    });

    it('paginates', async () => {
      const h = await threeHotels();
      const res = await search(`cityId=${h.city}&${stay}&guests=1&limit=2&page=2`).expect(200);
      expect(res.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
      expect(ids(res)).toEqual([h.dear]);
      await search(`cityId=${h.city}&${stay}&guests=1&limit=51`).expect(400);
    });
  });

  describe('GET /api/hotels (HTL-01 hotel list, A-506)', () => {
    const list = (q: string, who?: AuthUser) => {
      const req = t.http.get(`/api/hotels?${q}`);
      return who ? req.set(...asUser(who)) : req;
    };
    const names = (body: { items: { name: string }[] }) => body.items.map((h) => h.name);

    it('shows active hotels to everyone, and deactivated ones too to admins (isActive filter)', async () => {
      const city = await makeCity();
      const { hotelId } = await makeHotel(city, [], { name: 'Alpha', starClass: 4 });
      await makeHotel(city, [], { name: 'Bravo', isActive: false });
      await makeHotel(city, [], { name: 'Charlie' });

      const open = await list(`cityId=${city}`).expect(200);
      expect(names(open.body)).toEqual(['Alpha', 'Charlie']);
      expect(open.body).toMatchObject({ page: 1, limit: 10, total: 2, totalPages: 1 });
      expect(open.body.items[0]).toEqual({
        _id: hotelId,
        name: 'Alpha',
        address: '1 St',
        cityId: city,
        countryCode: 'EG',
        starClass: 4,
        imageUrl: null,
        ratingAvg: null,
        ratingCount: 0,
        isActive: true,
        createdAt: expect.any(String),
      });
      expect(names((await list(`cityId=${city}`, alice).expect(200)).body)).toEqual(['Alpha', 'Charlie']);
      expect((await list(`cityId=${city}&isActive=false`).expect(200)).body).toMatchObject({ items: [], total: 0 });

      expect(names((await list(`cityId=${city}`, admin).expect(200)).body)).toEqual(['Alpha', 'Bravo', 'Charlie']);
      expect(names((await list(`cityId=${city}&isActive=false`, admin).expect(200)).body)).toEqual(['Bravo']);
      expect(names((await list(`cityId=${city}&isActive=true`, admin).expect(200)).body)).toEqual(['Alpha', 'Charlie']);
      await list('isActive=maybe', admin).expect(400);
    });

    it('filters by name (case-insensitive, matched literally), city and country, and sorts and pages', async () => {
      const city = await makeCity();
      await makeHotel(city, [], { name: 'Nile View', starClass: 5 });
      await makeHotel(city, [], { name: 'Nile Garden', starClass: 3 });
      await makeHotel(city, [], { name: 'Desert Inn', starClass: 4 });
      const paris = await makeCity('Europe/Paris', 'FR');
      await makeHotel(paris, [], { name: 'Nile on the Seine' }, 'FR');

      expect(names((await list(`cityId=${city}&search=nile`).expect(200)).body)).toEqual(['Nile Garden', 'Nile View']);
      expect((await list(`cityId=${city}&search=${encodeURIComponent('.*')}`).expect(200)).body.total).toBe(0);
      expect(names((await list('countryCode=fr&search=nile').expect(200)).body)).toEqual(['Nile on the Seine']);

      const byStars = await list(`cityId=${city}&sort=-starClass`).expect(200);
      expect(names(byStars.body)).toEqual(['Nile View', 'Desert Inn', 'Nile Garden']);
      const second = await list(`cityId=${city}&limit=2&page=2`).expect(200);
      expect(second.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
      expect(names(second.body)).toEqual(['Nile View']);

      expect((await list('sort=address').expect(400)).body.code).toBe('INVALID_SORT');
      await list('limit=51').expect(400);
    });
  });

  describe('GET /api/hotels/:id/rooms/available (HTL-15) and GET /api/hotels/:id with dates (HTL-02)', () => {
    it('lists every free room, cheapest first, with the total stay price', async () => {
      const city = await makeCity();
      const { hotelId, roomIds } = await makeHotel(city, [
        { occ: 4, price: 200.5, name: 'Suite' },
        { occ: 2, price: 99.99, name: 'Double' },
        { occ: 1, price: 50, name: 'Taken' },
        { occ: 1, price: 40, name: 'Off', isActive: false },
      ]);
      await claim(hotelId, roomIds[2], '2030-03-11', RoomNightKind.BOOKED);
      const res = await t.http.get(`/api/hotels/${hotelId}/rooms/available?${stay}`).expect(200);
      expect(res.body).toMatchObject({
        hotelId,
        checkIn: '2030-03-10',
        checkOut: '2030-03-13',
        nights: 3,
        currency: 'USD',
        page: 1,
        limit: 10,
        total: 2,
        totalPages: 1,
      });
      expect(res.body.items).toEqual([
        {
          _id: roomIds[1],
          name: 'Double',
          type: 'Double',
          beds: 1,
          maxOccupancy: 2,
          pricePerNight: 99.99,
          totalPrice: 299.97,
        },
        {
          _id: roomIds[0],
          name: 'Suite',
          type: 'Double',
          beds: 1,
          maxOccupancy: 4,
          pricePerNight: 200.5,
          totalPrice: 601.5,
        },
      ]);
    });

    it('validates dates and hides deactivated hotels (404 for the public)', async () => {
      const city = await makeCity();
      const { hotelId } = await makeHotel(city, [{ occ: 2, price: 100 }]);
      const url = (q: string) => `/api/hotels/${hotelId}/rooms/available?${q}`;
      expect((await t.http.get(url('checkIn=2030-03-10&checkOut=2030-03-10')).expect(400)).body.code).toBe(
        'INVALID_DATE_RANGE',
      );
      expect((await t.http.get(url('checkIn=2020-03-10&checkOut=2020-03-12')).expect(400)).body.code).toBe(
        'CHECK_IN_IN_PAST',
      );
      await t.http.get(url('checkIn=2030-03-10')).expect(400);
      await t.http.get(`/api/hotels/${new Types.ObjectId()}/rooms/available?${stay}`).expect(404);
      await hotels.updateOne({ _id: hotelId }, { $set: { isActive: false } });
      await t.http.get(url(stay)).expect(404);
      const asAdmin = await t.http
        .get(url(stay))
        .set(...asUser(admin))
        .expect(200);
      expect(asAdmin.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
    });

    it('pages the free rooms in the shared envelope and sorts them by price (GEN-05)', async () => {
      const city = await makeCity();
      const { hotelId } = await makeHotel(city, [
        { occ: 2, price: 120, name: 'A' },
        { occ: 2, price: 80, name: 'B' },
        { occ: 2, price: 100, name: 'C' },
      ]);
      const url = (q: string) => `/api/hotels/${hotelId}/rooms/available?${stay}&${q}`;
      const prices = (body: { items: { pricePerNight: number }[] }) => body.items.map((r) => r.pricePerNight);

      const first = await t.http.get(url('limit=2')).expect(200);
      expect(prices(first.body)).toEqual([80, 100]);
      expect(first.body).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2, nights: 3 });
      const second = await t.http.get(url('limit=2&page=2')).expect(200);
      expect(prices(second.body)).toEqual([120]);
      const dearest = await t.http.get(url('limit=2&sort=-pricePerNight')).expect(200);
      expect(prices(dearest.body)).toEqual([120, 100]);

      expect((await t.http.get(url('sort=name')).expect(400)).body.code).toBe('INVALID_SORT');
      await t.http.get(url('limit=51')).expect(400);
      await t.http.get(url('page=0')).expect(400);
    });

    it('the hotel page lists availableRooms only when both dates are given', async () => {
      const city = await makeCity();
      const { hotelId, roomIds } = await makeHotel(city, [
        { occ: 2, price: 100 },
        { occ: 2, price: 80 },
      ]);
      await claim(hotelId, roomIds[0], '2030-03-10', RoomNightKind.BLOCKED);
      const plain = await t.http.get(`/api/hotels/${hotelId}`).expect(200);
      expect(plain.body.availableRooms).toBeUndefined();
      expect(plain.body.rooms).toHaveLength(2);
      const dated = await t.http.get(`/api/hotels/${hotelId}?${stay}`).expect(200);
      expect(dated.body.availableRooms).toEqual([expect.objectContaining({ _id: roomIds[1], totalPrice: 240 })]);
      await t.http.get(`/api/hotels/${hotelId}?checkIn=2030-03-10`).expect(400);
    });

    it('the exported findFreeRooms (for Member 6) follows the same rule and is empty for an inactive hotel', async () => {
      const availability = t.app.get(AvailabilityService);
      const city = await makeCity();
      const { hotelId, roomIds } = await makeHotel(city, [
        { occ: 2, price: 100 },
        { occ: 2, price: 80 },
      ]);
      await claim(hotelId, roomIds[0], '2030-03-11', RoomNightKind.HELD, new Date(Date.now() + 600_000));
      const free = await availability.findFreeRooms(hotelId, d('2030-03-10'), d('2030-03-13'));
      expect(free.map((r) => String(r._id))).toEqual([roomIds[1]]);
      const later = await availability.findFreeRooms(hotelId, d('2030-03-10'), d('2030-03-13'), {
        now: new Date(Date.now() + 3_600_000),
      });
      expect(later).toHaveLength(2);
      await hotels.updateOne({ _id: hotelId }, { $set: { isActive: false } });
      expect(await availability.findFreeRooms(hotelId, d('2030-03-10'), d('2030-03-13'))).toEqual([]);
    });
  });

  describe('GET /api/itineraries/:id/hotels (ITN-25)', () => {
    async function makeItinerary(owner: AuthUser, cities: string[], startDate = '2030-03-01') {
      const it = await t.connection.model('Itinerary').create({
        ownerId: new Types.ObjectId(owner.id),
        title: 'Trip',
        countries: ['EG'],
        startDate: d(startDate),
        days: cities.map((cityId) => ({ cityId })),
        dayCount: cities.length,
        cityIds: [...new Set(cities)],
      });
      return String(it._id);
    }

    it("searches the chosen city group's city from its first day to the day after its last day", async () => {
      const cairo = await makeCity();
      const luxor = await makeCity();
      const cairoHotel = await makeHotel(cairo, [
        { occ: 2, price: 100, ranges: [{ startDate: d('2030-03-01'), endDate: d('2030-03-04') }] },
      ]);
      const luxorHotel = await makeHotel(luxor, [
        { occ: 2, price: 120, ranges: [{ startDate: d('2030-03-04'), endDate: d('2030-03-06') }] },
      ]);
      // Days 1-3 in Cairo (1-3 Mar), days 4-5 in Luxor (4-5 Mar), day 6 back in Cairo (6 Mar).
      const id = await makeItinerary(alice, [cairo, cairo, cairo, luxor, luxor, cairo]);

      const g1 = await t.http
        .get(`/api/itineraries/${id}/hotels?group=1&guests=2`)
        .set(...asUser(alice))
        .expect(200);
      expect(g1.body).toMatchObject({ checkIn: '2030-03-01', checkOut: '2030-03-04', total: 1 });
      expect(g1.body.group).toMatchObject({
        number: 1,
        cityId: cairo,
        firstDay: 1,
        lastDay: 3,
        startDate: '2030-03-01',
        endDate: '2030-03-03',
      });
      expect(g1.body.items[0]._id).toBe(cairoHotel.hotelId);

      const g2 = await t.http
        .get(`/api/itineraries/${id}/hotels?group=2&guests=2`)
        .set(...asUser(alice))
        .expect(200);
      expect(g2.body).toMatchObject({ checkIn: '2030-03-04', checkOut: '2030-03-06' });
      expect(g2.body.items.map((h: { _id: string }) => h._id)).toEqual([luxorHotel.hotelId]);

      // Group 3 is Cairo again on 6 Mar, outside the Cairo hotel's range.
      const g3 = await t.http
        .get(`/api/itineraries/${id}/hotels?group=3&guests=2`)
        .set(...asUser(alice))
        .expect(200);
      expect(g3.body).toMatchObject({ checkIn: '2030-03-06', checkOut: '2030-03-07', total: 0 });
    });

    it('applies the guest, room, price and rating filters of hotel search', async () => {
      const city = await makeCity();
      await makeHotel(city, [{ occ: 2, price: 100 }]);
      const id = await makeItinerary(alice, [city, city]);
      const get = async (q: string) =>
        (
          await t.http
            .get(`/api/itineraries/${id}/hotels?group=1&${q}`)
            .set(...asUser(alice))
            .expect(200)
        ).body.total;
      expect(await get('guests=2')).toBe(1);
      expect(await get('guests=3')).toBe(0);
      expect(await get('guests=2&maxPrice=99')).toBe(0);
      expect(await get('guests=2&minRating=1')).toBe(0);
      await t.http
        .get(`/api/itineraries/${id}/hotels?group=1&guests=2&sort=bogus`)
        .set(...asUser(alice))
        .expect(400);
    });

    it('rejects a group that does not exist, a past group and missing parameters (400)', async () => {
      const city = await makeCity();
      const id = await makeItinerary(alice, [city]);
      const res = await t.http
        .get(`/api/itineraries/${id}/hotels?group=2&guests=1`)
        .set(...asUser(alice))
        .expect(400);
      expect(res.body.code).toBe('CITY_GROUP_NOT_FOUND');
      await t.http
        .get(`/api/itineraries/${id}/hotels?group=0&guests=1`)
        .set(...asUser(alice))
        .expect(400);
      await t.http
        .get(`/api/itineraries/${id}/hotels?guests=1`)
        .set(...asUser(alice))
        .expect(400);
      await t.http
        .get(`/api/itineraries/${id}/hotels?group=1`)
        .set(...asUser(alice))
        .expect(400);
      const empty = await makeItinerary(alice, []);
      expect(
        (
          await t.http
            .get(`/api/itineraries/${empty}/hotels?group=1&guests=1`)
            .set(...asUser(alice))
            .expect(400)
        ).body.code,
      ).toBe('CITY_GROUP_NOT_FOUND');
      const past = await makeItinerary(alice, [city], '2020-01-01');
      expect(
        (
          await t.http
            .get(`/api/itineraries/${past}/hotels?group=1&guests=1`)
            .set(...asUser(alice))
            .expect(400)
        ).body.code,
      ).toBe('CHECK_IN_IN_PAST');
    });

    it('is for the itinerary owner only: another user gets 404, other roles 403, guests 401', async () => {
      const city = await makeCity();
      const id = await makeItinerary(alice, [city]);
      const other = await t.http
        .get(`/api/itineraries/${id}/hotels?group=1&guests=1`)
        .set(...asUser(bob))
        .expect(404);
      expect(other.body.code).toBe('ITINERARY_NOT_FOUND');
      await t.http
        .get(`/api/itineraries/${new Types.ObjectId()}/hotels?group=1&guests=1`)
        .set(...asUser(alice))
        .expect(404);
      await t.http
        .get(`/api/itineraries/${id}/hotels?group=1&guests=1`)
        .set(...asUser(admin))
        .expect(403);
      await t.http.get(`/api/itineraries/${id}/hotels?group=1&guests=1`).expect(401);
      await t.http
        .get(`/api/itineraries/not-an-id/hotels?group=1&guests=1`)
        .set(...asUser(alice))
        .expect(400);
    });
  });
});
