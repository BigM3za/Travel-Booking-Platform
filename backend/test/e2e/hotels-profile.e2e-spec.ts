// Owner: Member 5. HTL-01, HTL-02, HTL-03, HTL-05 (room fields), HTL-09, HTL-10, GEN-08 (hotel photos).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Model, Types } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { ProviderType, Role } from '../../src/common/enums';
import { Hotel } from '../../src/hotels/schemas/hotel.schema';
import { Room } from '../../src/hotels/schemas/room.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

// A real 1x1 PNG, and bytes that are not an image.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4 not really an image');

describe('Hotels: profile, photos, policies and rooms (HTL-01, HTL-02, HTL-03, HTL-05, HTL-09, HTL-10)', () => {
  let t: TestApp;
  let hotels: Model<Hotel>;
  let rooms: Model<Room>;
  let counter = 0;

  const admin = asUser({ id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN });
  const traveller: AuthUser = { id: new Types.ObjectId().toString(), email: 'u@test.com', role: Role.USER };
  const user = asUser(traveller);
  const moderatorFor = (hotelId: string) =>
    asUser({
      id: new Types.ObjectId().toString(),
      email: `mod-${hotelId}@test.com`,
      role: Role.HOTEL_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotelId },
    });

  const hotelBody = (overrides: Record<string, unknown> = {}) => ({
    name: `Nile Garden ${++counter}`,
    address: '12 River Walk, Cairo',
    cityId: 'cairo',
    countryCode: 'EG',
    description: 'Riverside hotel',
    starClass: 4,
    amenities: ['Pool', 'Free Wi-Fi'],
    ...overrides,
  });

  /** Creates a hotel through the API and returns its id and an assigned moderator. */
  async function makeHotel() {
    const res = await t.http
      .post('/api/hotels')
      .set(...admin)
      .send(hotelBody())
      .expect(201);
    const id = res.body._id as string;
    return { id, moderator: moderatorFor(id) };
  }

  const roomBody = (overrides: Record<string, unknown> = {}) => ({
    name: '101',
    type: 'Double',
    beds: 1,
    maxOccupancy: 2,
    pricePerNight: 90,
    ...overrides,
  });

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    hotels = t.app.get(getModelToken(Hotel.name));
    rooms = t.app.get(getModelToken(Room.name));
    await Promise.all([hotels.init(), rooms.init(), t.connection.model('HotelBooking').init()]);
    await t.connection.model('Country').insertMany([
      { _id: 'EG', code: 'EG', name: 'Egypt', currency: 'EGP' },
      { _id: 'FR', code: 'FR', name: 'France', currency: 'EUR' },
    ]);
    await t.connection.model('City').insertMany([
      { _id: 'cairo', cityId: 'cairo', name: 'Cairo', countryCode: 'EG', timezone: 'Africa/Cairo' },
      { _id: 'paris', cityId: 'paris', name: 'Paris', countryCode: 'FR', timezone: 'Europe/Paris' },
    ]);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('POST /api/hotels (HTL-01)', () => {
    it('lets an admin create a hotel with default policies, no photos and no rating', async () => {
      const res = await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ name: '  Sunrise Hotel ', amenities: ['Pool', 'pool', 'Spa'] }))
        .expect(201);
      expect(res.body).toMatchObject({
        name: 'Sunrise Hotel',
        cityId: 'cairo',
        countryCode: 'EG',
        starClass: 4,
        amenities: ['Pool', 'Spa'],
        images: [],
        policies: { checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [] },
        ratingAvg: null,
        ratingCount: 0,
        isActive: true,
      });
    });

    it('accepts a lowercase country code', async () => {
      const res = await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ countryCode: 'eg' }))
        .expect(201);
      expect(res.body.countryCode).toBe('EG');
    });

    it('rejects a city or country outside the reference data, or a city in another country (400 INVALID_LOCATION)', async () => {
      const unknownCity = await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ cityId: 'atlantis' }))
        .expect(400);
      expect(unknownCity.body.code).toBe('INVALID_LOCATION');
      expect(unknownCity.body.details[0].field).toBe('cityId');
      const unknownCountry = await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ countryCode: 'ZZ' }))
        .expect(400);
      expect(unknownCountry.body.details.map((d: { field: string }) => d.field)).toContain('countryCode');
      const mismatch = await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ cityId: 'paris', countryCode: 'EG' }))
        .expect(400);
      expect(mismatch.body.details[0].messages[0]).toMatch(/not in country/);
    });

    it('validates star class 1-5 (integer), required fields and unknown fields (400)', async () => {
      for (const starClass of [0, 6, 3.5]) {
        const res = await t.http
          .post('/api/hotels')
          .set(...admin)
          .send(hotelBody({ starClass }))
          .expect(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
      await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ name: '   ' }))
        .expect(400);
      const { address: _a, ...noAddress } = hotelBody();
      await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(noAddress)
        .expect(400);
      await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ ratingAvg: 5 }))
        .expect(400);
      await t.http
        .post('/api/hotels')
        .set(...admin)
        .send(hotelBody({ isActive: false }))
        .expect(400);
    });

    it('only an admin can create hotels: 403 for a user and a hotel moderator, 401 without login', async () => {
      const res = await t.http
        .post('/api/hotels')
        .set(...user)
        .send(hotelBody())
        .expect(403);
      expect(res.body.code).toBe('ROLE_NOT_ALLOWED');
      await t.http
        .post('/api/hotels')
        .set(...moderatorFor(new Types.ObjectId().toString()))
        .send(hotelBody())
        .expect(403);
      await t.http.post('/api/hotels').send(hotelBody()).expect(401);
    });
  });

  describe('GET /api/hotels/:id (HTL-02)', () => {
    it('shows the profile, policies, rating and active rooms to anyone, without login', async () => {
      const { id, moderator } = await makeHotel();
      await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderator)
        .send(roomBody())
        .expect(201);
      const res = await t.http.get(`/api/hotels/${id}`).expect(200);
      expect(res.body).toMatchObject({
        _id: id,
        policies: { checkInTime: '14:00', checkOutTime: '12:00' },
        ratingAvg: null,
        ratingCount: 0,
        amenities: ['Pool', 'Free Wi-Fi'],
      });
      expect(res.body.rooms).toHaveLength(1);
      expect(res.body.rooms[0]).toMatchObject({
        name: '101',
        type: 'Double',
        beds: 1,
        maxOccupancy: 2,
        pricePerNight: 90,
      });
    });

    it('answers 404 for an unknown id and 400 for a malformed id', async () => {
      const missing = await t.http.get(`/api/hotels/${new Types.ObjectId()}`).expect(404);
      expect(missing.body.code).toBe('HOTEL_NOT_FOUND');
      const bad = await t.http.get('/api/hotels/not-an-id').expect(400);
      expect(bad.body.code).toBe('VALIDATION_FAILED');
    });

    it('hides a deactivated hotel from the public but shows it to admins and its moderator (A-502)', async () => {
      const { id, moderator } = await makeHotel();
      await hotels.updateOne({ _id: id }, { $set: { isActive: false } });
      await t.http.get(`/api/hotels/${id}`).expect(404);
      await t.http
        .get(`/api/hotels/${id}`)
        .set(...user)
        .expect(404);
      await t.http
        .get(`/api/hotels/${id}`)
        .set(...moderatorFor(new Types.ObjectId().toString()))
        .expect(404);
      const asAdmin = await t.http
        .get(`/api/hotels/${id}`)
        .set(...admin)
        .expect(200);
      expect(asAdmin.body.isActive).toBe(false);
      await t.http
        .get(`/api/hotels/${id}`)
        .set(...moderator)
        .expect(200);
    });

    it('lists deactivated rooms only for the hotel moderator and admins', async () => {
      const { id, moderator } = await makeHotel();
      const room = await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderator)
        .send(roomBody())
        .expect(201);
      await rooms.updateOne({ _id: room.body._id }, { $set: { isActive: false } });
      expect((await t.http.get(`/api/hotels/${id}`).expect(200)).body.rooms).toHaveLength(0);
      const own = await t.http
        .get(`/api/hotels/${id}`)
        .set(...moderator)
        .expect(200);
      expect(own.body.rooms).toEqual([expect.objectContaining({ name: '101', isActive: false })]);
    });
  });

  describe('PATCH /api/hotels/:id (HTL-01)', () => {
    it('lets the assigned moderator edit name, address, description, star class and amenities', async () => {
      const { id, moderator } = await makeHotel();
      const res = await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ name: 'Renamed', address: '1 New St', description: 'New text', starClass: 5, amenities: ['Gym'] })
        .expect(200);
      expect(res.body).toMatchObject({
        name: 'Renamed',
        address: '1 New St',
        description: 'New text',
        starClass: 5,
        amenities: ['Gym'],
      });
    });

    it('lets the moderator move the hotel to another city and country from the reference data', async () => {
      const { id, moderator } = await makeHotel();
      const res = await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ cityId: 'paris', countryCode: 'FR' })
        .expect(200);
      expect(res.body).toMatchObject({ cityId: 'paris', countryCode: 'FR' });
    });

    it('rejects a city that is not in the hotel country, and an unknown city (400)', async () => {
      const { id, moderator } = await makeHotel();
      const res = await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ cityId: 'paris' })
        .expect(400);
      expect(res.body.code).toBe('INVALID_LOCATION');
      await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ cityId: 'atlantis' })
        .expect(400);
    });

    it('rejects an empty body (NOTHING_TO_UPDATE) and invalid values (400)', async () => {
      const { id, moderator } = await makeHotel();
      const empty = await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({})
        .expect(400);
      expect(empty.body.code).toBe('NOTHING_TO_UPDATE');
      await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ starClass: 7 })
        .expect(400);
      await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ name: '' })
        .expect(400);
      await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderator)
        .send({ isActive: false })
        .expect(400);
    });

    it('only the moderator assigned to this hotel can edit it (403 for others, 401 without login)', async () => {
      const { id } = await makeHotel();
      const other = await t.http
        .patch(`/api/hotels/${id}`)
        .set(...moderatorFor(new Types.ObjectId().toString()))
        .send({ name: 'X' })
        .expect(403);
      expect(other.body.code).toBe('PROVIDER_NOT_ASSIGNED');
      await t.http
        .patch(`/api/hotels/${id}`)
        .set(...admin)
        .send({ name: 'X' })
        .expect(403);
      await t.http
        .patch(`/api/hotels/${id}`)
        .set(...user)
        .send({ name: 'X' })
        .expect(403);
      await t.http.patch(`/api/hotels/${id}`).send({ name: 'X' }).expect(401);
    });

    it('answers 404 when the assigned hotel no longer exists', async () => {
      const ghost = new Types.ObjectId().toString();
      const res = await t.http
        .patch(`/api/hotels/${ghost}`)
        .set(...moderatorFor(ghost))
        .send({ name: 'X' })
        .expect(404);
      expect(res.body.code).toBe('HOTEL_NOT_FOUND');
    });
  });

  describe('Hotel photos (HTL-01, GEN-08)', () => {
    const upload = (id: string, moderator: [string, string], body = PNG, name = 'lobby.png', type = 'image/png') =>
      t.http
        .post(`/api/hotels/${id}/images`)
        .set(...moderator)
        .attach('image', body, { filename: name, contentType: type });

    it('stores a photo and serves it', async () => {
      const { id, moderator } = await makeHotel();
      const res = await upload(id, moderator).expect(201);
      expect(res.body.images).toHaveLength(1);
      expect(res.body.images[0]).toMatchObject({ mimeType: 'image/png', originalName: 'lobby.png' });
      await t.http.get(res.body.images[0].url).expect(200);
    });

    it('rejects a non-image and a missing file (400)', async () => {
      const { id, moderator } = await makeHotel();
      const pdf = await upload(id, moderator, PDF, 'x.png', 'image/png').expect(400);
      expect(pdf.body.code).toBe('INVALID_IMAGE_TYPE');
      const none = await t.http
        .post(`/api/hotels/${id}/images`)
        .set(...moderator)
        .expect(400);
      expect(none.body.code).toBe('IMAGE_REQUIRED');
    });

    it('allows at most 5 photos: the 6th is 409 IMAGE_LIMIT_REACHED and leaves no file behind', async () => {
      const { id, moderator } = await makeHotel();
      for (let i = 0; i < 5; i++) await upload(id, moderator).expect(201);
      const res = await upload(id, moderator).expect(409);
      expect(res.body.code).toBe('IMAGE_LIMIT_REACHED');
      expect((await hotels.findById(id).lean())!.images).toHaveLength(5);
    });

    it('never goes over 5 photos with parallel uploads', async () => {
      const { id, moderator } = await makeHotel();
      for (let i = 0; i < 3; i++) await upload(id, moderator).expect(201);
      const results = await Promise.all(Array.from({ length: 6 }, () => upload(id, moderator)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect((await hotels.findById(id).lean())!.images).toHaveLength(5);
    });

    it('deletes a photo and its file; an unknown photo is 404', async () => {
      const { id, moderator } = await makeHotel();
      const added = await upload(id, moderator).expect(201);
      const image = added.body.images[0];
      const file = join(t.uploadDir, image.url.replace('/uploads/', ''));
      expect(existsSync(file)).toBe(true);
      const res = await t.http
        .delete(`/api/hotels/${id}/images/${image._id}`)
        .set(...moderator)
        .expect(200);
      expect(res.body.images).toHaveLength(0);
      expect(existsSync(file)).toBe(false);
      const again = await t.http
        .delete(`/api/hotels/${id}/images/${image._id}`)
        .set(...moderator)
        .expect(404);
      expect(again.body.code).toBe('IMAGE_NOT_FOUND');
      await t.http
        .delete(`/api/hotels/${id}/images/bad`)
        .set(...moderator)
        .expect(400);
    });

    it('only the assigned moderator manages photos (403)', async () => {
      const { id, moderator } = await makeHotel();
      const added = await upload(id, moderator).expect(201);
      const other = moderatorFor(new Types.ObjectId().toString());
      await upload(id, other).expect(403);
      await upload(id, admin).expect(403);
      await t.http
        .delete(`/api/hotels/${id}/images/${added.body.images[0]._id}`)
        .set(...other)
        .expect(403);
    });
  });

  describe('PUT /api/hotels/:id/policies (HTL-09, HTL-10)', () => {
    it('sets check-in/out times and refund tiers (stored highest threshold first) and shows them on the hotel page', async () => {
      const { id, moderator } = await makeHotel();
      const body = {
        checkInTime: '15:00',
        checkOutTime: '11:30',
        cancellationTiers: [
          { daysBefore: 0, refundPercent: 0 },
          { daysBefore: 14, refundPercent: 100 },
          { daysBefore: 7, refundPercent: 50 },
        ],
      };
      await t.http
        .put(`/api/hotels/${id}/policies`)
        .set(...moderator)
        .send(body)
        .expect(200);
      const page = await t.http.get(`/api/hotels/${id}`).expect(200);
      expect(page.body.policies).toEqual({
        checkInTime: '15:00',
        checkOutTime: '11:30',
        cancellationTiers: [
          { daysBefore: 14, refundPercent: 100 },
          { daysBefore: 7, refundPercent: 50 },
          { daysBefore: 0, refundPercent: 0 },
        ],
      });
    });

    it('accepts an empty tier list (no refund)', async () => {
      const { id, moderator } = await makeHotel();
      const res = await t.http
        .put(`/api/hotels/${id}/policies`)
        .set(...moderator)
        .send({ checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [] })
        .expect(200);
      expect(res.body.policies.cancellationTiers).toEqual([]);
    });

    it('rejects a repeated daysBefore threshold (400 DUPLICATE_TIER_THRESHOLD)', async () => {
      const { id, moderator } = await makeHotel();
      const res = await t.http
        .put(`/api/hotels/${id}/policies`)
        .set(...moderator)
        .send({
          checkInTime: '14:00',
          checkOutTime: '12:00',
          cancellationTiers: [
            { daysBefore: 7, refundPercent: 50 },
            { daysBefore: 7, refundPercent: 20 },
          ],
        })
        .expect(400);
      expect(res.body.code).toBe('DUPLICATE_TIER_THRESHOLD');
    });

    it('validates thresholds (integer >= 0), refund 0-100 and HH:mm times (400)', async () => {
      const { id, moderator } = await makeHotel();
      const send = (body: Record<string, unknown>) =>
        t.http
          .put(`/api/hotels/${id}/policies`)
          .set(...moderator)
          .send({ checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [], ...body });
      await send({ cancellationTiers: [{ daysBefore: -1, refundPercent: 50 }] }).expect(400);
      await send({ cancellationTiers: [{ daysBefore: 1.5, refundPercent: 50 }] }).expect(400);
      await send({ cancellationTiers: [{ daysBefore: 3, refundPercent: 101 }] }).expect(400);
      await send({ cancellationTiers: [{ daysBefore: 3, refundPercent: -5 }] }).expect(400);
      await send({ checkInTime: '25:00' }).expect(400);
      await send({ checkOutTime: '9:00' }).expect(400);
      await send({ cancellationTiers: undefined }).expect(400);
    });

    it('only the assigned moderator sets policies (403)', async () => {
      const { id } = await makeHotel();
      const body = { checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [] };
      await t.http
        .put(`/api/hotels/${id}/policies`)
        .set(...moderatorFor(new Types.ObjectId().toString()))
        .send(body)
        .expect(403);
      await t.http
        .put(`/api/hotels/${id}/policies`)
        .set(...admin)
        .send(body)
        .expect(403);
    });
  });

  describe('POST /api/hotels/:id/rooms (HTL-03)', () => {
    it('adds a room with no bookable dates yet (A-24)', async () => {
      const { id, moderator } = await makeHotel();
      const res = await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderator)
        .send(roomBody({ name: ' 201 ' }))
        .expect(201);
      expect(res.body).toMatchObject({
        hotelId: id,
        name: '201',
        type: 'Double',
        beds: 1,
        maxOccupancy: 2,
        pricePerNight: 90,
        availabilityRanges: [],
        isActive: true,
      });
    });

    it('keeps room names unique within a hotel (409 ROOM_NAME_TAKEN) but not across hotels', async () => {
      const a = await makeHotel();
      const b = await makeHotel();
      await t.http
        .post(`/api/hotels/${a.id}/rooms`)
        .set(...a.moderator)
        .send(roomBody())
        .expect(201);
      const dup = await t.http
        .post(`/api/hotels/${a.id}/rooms`)
        .set(...a.moderator)
        .send(roomBody({ type: 'Suite' }))
        .expect(409);
      expect(dup.body.code).toBe('ROOM_NAME_TAKEN');
      await t.http
        .post(`/api/hotels/${b.id}/rooms`)
        .set(...b.moderator)
        .send(roomBody())
        .expect(201);
    });

    it('validates beds >= 1, max occupancy >= 1 and price per night > 0 (400)', async () => {
      const { id, moderator } = await makeHotel();
      const post = (o: Record<string, unknown>) =>
        t.http
          .post(`/api/hotels/${id}/rooms`)
          .set(...moderator)
          .send(roomBody(o));
      await post({ maxOccupancy: 0 }).expect(400);
      await post({ maxOccupancy: 1.5 }).expect(400);
      await post({ beds: 0 }).expect(400);
      await post({ pricePerNight: 0 }).expect(400);
      await post({ pricePerNight: -10 }).expect(400);
      await post({ pricePerNight: 10.999 }).expect(400);
      await post({ name: '' }).expect(400);
      await post({ type: undefined }).expect(400);
      await post({ hotelId: id }).expect(400);
      await post({ maxOccupancy: 1, pricePerNight: 0.01 }).expect(201);
    });

    it('only the assigned moderator adds rooms (403), and a missing hotel is 404', async () => {
      const { id } = await makeHotel();
      await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderatorFor(new Types.ObjectId().toString()))
        .send(roomBody())
        .expect(403);
      await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...admin)
        .send(roomBody())
        .expect(403);
      await t.http.post(`/api/hotels/${id}/rooms`).send(roomBody()).expect(401);
      const ghost = new Types.ObjectId().toString();
      const res = await t.http
        .post(`/api/hotels/${ghost}/rooms`)
        .set(...moderatorFor(ghost))
        .send(roomBody())
        .expect(404);
      expect(res.body.code).toBe('HOTEL_NOT_FOUND');
    });
  });

  describe('PATCH /api/hotels/:id/rooms/:roomId (HTL-05)', () => {
    it('edits beds, occupancy and price', async () => {
      const { id, moderator } = await makeHotel();
      const room = await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderator)
        .send(roomBody())
        .expect(201);
      const res = await t.http
        .patch(`/api/hotels/${id}/rooms/${room.body._id}`)
        .set(...moderator)
        .send({ beds: 2, maxOccupancy: 3, pricePerNight: 120.5 })
        .expect(200);
      expect(res.body).toMatchObject({ beds: 2, maxOccupancy: 3, pricePerNight: 120.5, name: '101' });
    });

    it('a price change does not affect an existing reservation', async () => {
      const { id, moderator } = await makeHotel();
      const room = await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderator)
        .send(roomBody({ pricePerNight: 100 }))
        .expect(201);
      await rooms.updateOne(
        { _id: room.body._id },
        {
          $set: {
            availabilityRanges: [
              { startDate: new Date('2030-01-01T00:00:00Z'), endDate: new Date('2030-02-01T00:00:00Z') },
            ],
          },
        },
      );
      const hold = await t.http
        .post('/api/hotel-bookings')
        .set(...user)
        .send({
          hotelId: id,
          checkIn: '2030-01-10',
          checkOut: '2030-01-12',
          rooms: [{ roomId: room.body._id, adults: 1, childrenAges: [] }],
        })
        .expect(201);
      await t.http
        .patch(`/api/hotels/${id}/rooms/${room.body._id}`)
        .set(...moderator)
        .send({ pricePerNight: 300 })
        .expect(200);
      const booking = await t.http
        .get(`/api/hotel-bookings/${hold.body._id ?? hold.body.id}`)
        .set(...user)
        .expect(200);
      expect(booking.body.rooms[0].pricePerNight).toBe(100);
      expect(booking.body.total).toBe(200);
    });

    it('rejects an empty body, invalid values and unknown fields (400)', async () => {
      const { id, moderator } = await makeHotel();
      const room = await t.http
        .post(`/api/hotels/${id}/rooms`)
        .set(...moderator)
        .send(roomBody())
        .expect(201);
      const url = `/api/hotels/${id}/rooms/${room.body._id}`;
      const empty = await t.http
        .patch(url)
        .set(...moderator)
        .send({})
        .expect(400);
      expect(empty.body.code).toBe('NOTHING_TO_UPDATE');
      await t.http
        .patch(url)
        .set(...moderator)
        .send({ maxOccupancy: 0 })
        .expect(400);
      await t.http
        .patch(url)
        .set(...moderator)
        .send({ pricePerNight: 0 })
        .expect(400);
      await t.http
        .patch(url)
        .set(...moderator)
        .send({ hotelId: new Types.ObjectId() })
        .expect(400);
    });

    it("can't reach a room of another hotel (404 ROOM_NOT_FOUND) or a malformed room id (400)", async () => {
      const a = await makeHotel();
      const b = await makeHotel();
      const roomOfB = await t.http
        .post(`/api/hotels/${b.id}/rooms`)
        .set(...b.moderator)
        .send(roomBody())
        .expect(201);
      const res = await t.http
        .patch(`/api/hotels/${a.id}/rooms/${roomOfB.body._id}`)
        .set(...a.moderator)
        .send({ beds: 3 })
        .expect(404);
      expect(res.body.code).toBe('ROOM_NOT_FOUND');
      await t.http
        .patch(`/api/hotels/${b.id}/rooms/${roomOfB.body._id}`)
        .set(...a.moderator)
        .send({ beds: 3 })
        .expect(403);
      await t.http
        .patch(`/api/hotels/${a.id}/rooms/nope`)
        .set(...a.moderator)
        .send({ beds: 3 })
        .expect(400);
    });
  });
});
