// Owner: Member 5. HTL-23, HTL-24, HTL-02 (reviews on the page), GEN-10 review moderation handler, A-49, ACC-12.
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, BookingStatus, ProviderType, Role, RoomNightKind } from '../../src/common/enums';
import { HotelBooking } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { Hotel } from '../../src/hotels/schemas/hotel.schema';
import { Review } from '../../src/hotels/schemas/review.schema';
import { RoomNight } from '../../src/hotels/schemas/room-night.schema';
import { Room } from '../../src/hotels/schemas/room.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Hotels: reviews and ratings (HTL-23, HTL-24)', () => {
  let t: TestApp;
  let hotels: Model<Hotel>;
  let rooms: Model<Room>;
  let bookings: Model<HotelBooking>;
  let nights: Model<RoomNight>;
  let reviews: Model<Review>;
  let counter = 0;

  const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN };

  /** A traveller who exists in the users collection (for author names). */
  async function makeUser(name: string, status = AccountStatus.ACTIVE): Promise<AuthUser> {
    const email = `${name.toLowerCase().replace(/\s/g, '')}${++counter}@test.com`;
    const user = await t.connection.model('User').create({ name, email, passwordHash: 'x', role: Role.USER, status });
    return { id: String(user._id), email, role: Role.USER };
  }

  /** A hotel with `roomCount` rooms bookable from March 2030 for a year. */
  async function makeHotel(roomCount = 2) {
    const hotel = await hotels.create({
      name: `Review Hotel ${++counter}`,
      address: '1 St',
      cityId: 'cairo',
      countryCode: 'EG',
      starClass: 4,
    });
    const created = await rooms.insertMany(
      Array.from({ length: roomCount }, (_, i) => ({
        hotelId: hotel._id,
        name: `R${i + 1}`,
        type: 'Double',
        beds: 1,
        maxOccupancy: 2,
        pricePerNight: 100,
        availabilityRanges: [
          { startDate: new Date('2030-03-01T00:00:00Z'), endDate: new Date('2031-03-01T00:00:00Z') },
        ],
      })),
    );
    return { hotelId: String(hotel._id), roomIds: created.map((r) => String(r._id)) };
  }

  let nextNight = 0;
  /** A reservation through Member 6's hold endpoint, then moved to `status` the way Member 6's flows do. Every call gets its own night. */
  async function booking(
    user: AuthUser,
    hotel: { hotelId: string; roomIds: string[] },
    status = BookingStatus.COMPLETED,
    roomCount = 1,
  ) {
    const night = (offset: number) =>
      new Date(Date.UTC(2030, 2, 1) + (nextNight + offset) * 86_400_000).toISOString().slice(0, 10);
    const [checkIn, checkOut] = [night(0), night(1)];
    nextNight += 1;
    const res = await t.http
      .post('/api/hotel-bookings')
      .set(...asUser(user))
      .send({
        hotelId: hotel.hotelId,
        checkIn,
        checkOut,
        rooms: hotel.roomIds.slice(0, roomCount).map((roomId) => ({ roomId, adults: 1, childrenAges: [] })),
      })
      .expect(201);
    const id = (res.body._id ?? res.body.id) as string;
    if (status !== BookingStatus.PENDING_PAYMENT) {
      await bookings.updateOne({ _id: id }, { $set: { status, reference: `HB-R${counter++}` } });
      await nights.updateMany(
        { bookingId: new Types.ObjectId(id) },
        { $set: { kind: RoomNightKind.BOOKED }, $unset: { expiresAt: 1 } },
      );
    }
    return id;
  }

  const review = (user: AuthUser, bookingId: string, body: Record<string, unknown>) =>
    t.http
      .post(`/api/hotel-bookings/${bookingId}/review`)
      .set(...asUser(user))
      .send(body);
  const rating = async (hotelId: string) => {
    const h = await hotels.findById(hotelId).lean();
    return { ratingAvg: h!.ratingAvg, ratingCount: h!.ratingCount };
  };

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    hotels = t.app.get(getModelToken(Hotel.name));
    rooms = t.app.get(getModelToken(Room.name));
    bookings = t.app.get(getModelToken(HotelBooking.name));
    nights = t.app.get(getModelToken(RoomNight.name));
    reviews = t.app.get(getModelToken(Review.name));
    await Promise.all([
      hotels.init(),
      rooms.init(),
      bookings.init(),
      nights.init(),
      reviews.init(),
      t.connection.model('Report').init(),
    ]);
    await t.connection
      .model('City')
      .create({ _id: 'cairo', cityId: 'cairo', name: 'Cairo', countryCode: 'EG', timezone: 'Africa/Cairo' });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('POST /api/hotel-bookings/:id/review (HTL-23)', () => {
    it("lets the owner of a Completed stay rate it once, and updates the hotel's average", async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      const bookingId = await booking(alice, hotel);
      const res = await review(alice, bookingId, { rating: 4, text: '  Great view  ' }).expect(201);
      expect(res.body).toMatchObject({
        hotelId: hotel.hotelId,
        bookingId,
        rating: 4,
        text: 'Great view',
        authorName: 'Alice',
        isHidden: false,
      });
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 4, ratingCount: 1 });
    });

    it('the text is optional and may be up to 1000 characters', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      const noText = await review(alice, await booking(alice, hotel), { rating: 5 }).expect(201);
      expect(noText.body.text).toBe('');
      await review(alice, await booking(alice, hotel), { rating: 3, text: 'x'.repeat(1000) }).expect(201);
      await review(alice, await booking(alice, hotel), { rating: 3, text: 'x'.repeat(1001) }).expect(400);
    });

    it('validates the rating: a whole number from 1 to 5 (400)', async () => {
      const alice = await makeUser('Alice');
      const bookingId = await booking(alice, await makeHotel());
      for (const bad of [0, 6, 4.5, 'good', null]) {
        expect((await review(alice, bookingId, { rating: bad }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      }
      await review(alice, bookingId, {}).expect(400);
      await review(alice, bookingId, { rating: 5, hotelId: new Types.ObjectId() }).expect(400);
    });

    it('is refused before the stay is Completed (409 BOOKING_NOT_COMPLETED)', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      for (const status of [
        BookingStatus.PENDING_PAYMENT,
        BookingStatus.CONFIRMED,
        BookingStatus.CANCELLED,
        BookingStatus.EXPIRED,
      ]) {
        const res = await review(alice, await booking(alice, hotel, status), { rating: 5 }).expect(409);
        expect(res.body.code).toBe('BOOKING_NOT_COMPLETED');
      }
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: null, ratingCount: 0 });
    });

    it('one review per reservation, however many rooms it had (409 REVIEW_ALREADY_EXISTS)', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel(2);
      const bookingId = await booking(alice, hotel, BookingStatus.COMPLETED, 2);
      await review(alice, bookingId, { rating: 5 }).expect(201);
      const again = await review(alice, bookingId, { rating: 1 }).expect(409);
      expect(again.body.code).toBe('REVIEW_ALREADY_EXISTS');
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 5, ratingCount: 1 });
    });

    it('concurrency: 5 parallel reviews of the same reservation, exactly one is saved', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      const bookingId = await booking(alice, hotel);
      const results = await Promise.all([1, 2, 3, 4, 5].map((r) => review(alice, bookingId, { rating: r })));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect(await reviews.countDocuments({ bookingId: new Types.ObjectId(bookingId) })).toBe(1);
      expect((await rating(hotel.hotelId)).ratingCount).toBe(1);
    });

    it('concurrency: 6 guests reviewing the same hotel at once give an exact average and count', async () => {
      const hotel = await makeHotel();
      const guests = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => makeUser(`Guest ${i}`)));
      const ids: string[] = [];
      for (const g of guests) ids.push(await booking(g, hotel));
      const scores = [5, 4, 3, 5, 2, 4];
      const results = await Promise.all(guests.map((g, i) => review(g, ids[i], { rating: scores[i] })));
      expect(results.every((r) => r.status === 201)).toBe(true);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 3.83, ratingCount: 6 });
    });

    it("only the reservation's owner: another user gets 404, other roles 403, guests 401", async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const hotel = await makeHotel();
      const bookingId = await booking(alice, hotel);
      expect((await review(bob, bookingId, { rating: 1 }).expect(404)).body.code).toBe('BOOKING_NOT_FOUND');
      await review(alice, new Types.ObjectId().toString(), { rating: 1 }).expect(404);
      await review(alice, 'not-an-id', { rating: 1 }).expect(400);
      await review(admin, bookingId, { rating: 1 }).expect(403);
      const moderator: AuthUser = {
        id: new Types.ObjectId().toString(),
        email: 'm@test.com',
        role: Role.HOTEL_MODERATOR,
        moderatorAssignment: { providerType: ProviderType.HOTEL, providerId: hotel.hotelId },
      };
      await review(moderator, bookingId, { rating: 5 }).expect(403);
      await t.http.post(`/api/hotel-bookings/${bookingId}/review`).send({ rating: 5 }).expect(401);
    });
  });

  describe('GET /api/hotel-bookings/:id/review (HTL-23)', () => {
    it('returns null before the review, the review after it, and null again after a delete', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      const bookingId = await booking(alice, hotel);
      const mine = () =>
        t.http
          .get(`/api/hotel-bookings/${bookingId}/review`)
          .set(...asUser(alice))
          .expect(200);
      expect((await mine()).body).toEqual({ review: null });
      const created = await review(alice, bookingId, { rating: 5, text: 'Lovely' }).expect(201);
      const found = (await mine()).body.review;
      expect(found).toMatchObject({
        _id: created.body._id,
        bookingId,
        userId: alice.id,
        rating: 5,
        text: 'Lovely',
        authorName: 'Alice',
      });
      await t.http
        .delete(`/api/reviews/${created.body._id}`)
        .set(...asUser(alice))
        .expect(204);
      expect((await mine()).body).toEqual({ review: null });
    });

    it('a reservation that is not Completed yet has no review (null)', async () => {
      const alice = await makeUser('Alice');
      const bookingId = await booking(alice, await makeHotel(), BookingStatus.CONFIRMED);
      const res = await t.http
        .get(`/api/hotel-bookings/${bookingId}/review`)
        .set(...asUser(alice))
        .expect(200);
      expect(res.body).toEqual({ review: null });
    });

    it("only the reservation's owner: another user gets 404, other roles 403, guests 401", async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const bookingId = await booking(alice, await makeHotel());
      await review(alice, bookingId, { rating: 4 }).expect(201);
      const res = await t.http
        .get(`/api/hotel-bookings/${bookingId}/review`)
        .set(...asUser(bob))
        .expect(404);
      expect(res.body.code).toBe('BOOKING_NOT_FOUND');
      await t.http
        .get('/api/hotel-bookings/not-an-id/review')
        .set(...asUser(alice))
        .expect(400);
      await t.http
        .get(`/api/hotel-bookings/${bookingId}/review`)
        .set(...asUser(admin))
        .expect(403);
      await t.http.get(`/api/hotel-bookings/${bookingId}/review`).expect(401);
    });
  });

  describe('PATCH and DELETE /api/reviews/:id (HTL-23)', () => {
    it('the author edits the rating and text, and the average is recalculated', async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const hotel = await makeHotel();
      const a = await review(alice, await booking(alice, hotel), { rating: 2, text: 'Meh' }).expect(201);
      await review(bob, await booking(bob, hotel), { rating: 4 }).expect(201);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 3, ratingCount: 2 });
      const res = await t.http
        .patch(`/api/reviews/${a.body._id}`)
        .set(...asUser(alice))
        .send({ rating: 5, text: '' })
        .expect(200);
      expect(res.body).toMatchObject({ rating: 5, text: '' });
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 4.5, ratingCount: 2 });
    });

    it('rejects an empty or invalid edit (400), and edits by anyone else (404)', async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const a = await review(alice, await booking(alice, await makeHotel()), { rating: 3 }).expect(201);
      const url = `/api/reviews/${a.body._id}`;
      expect(
        (
          await t.http
            .patch(url)
            .set(...asUser(alice))
            .send({})
            .expect(400)
        ).body.code,
      ).toBe('NOTHING_TO_UPDATE');
      await t.http
        .patch(url)
        .set(...asUser(alice))
        .send({ rating: 7 })
        .expect(400);
      await t.http
        .patch(url)
        .set(...asUser(alice))
        .send({ text: 'y'.repeat(1001) })
        .expect(400);
      expect(
        (
          await t.http
            .patch(url)
            .set(...asUser(bob))
            .send({ rating: 1 })
            .expect(404)
        ).body.code,
      ).toBe('REVIEW_NOT_FOUND');
      await t.http
        .patch(url)
        .set(...asUser(admin))
        .send({ rating: 1 })
        .expect(403);
      await t.http.patch(url).send({ rating: 1 }).expect(401);
      await t.http
        .patch('/api/reviews/bad')
        .set(...asUser(alice))
        .send({ rating: 1 })
        .expect(400);
    });

    it('the author deletes their review (204); the hotel becomes unrated again; others get 404', async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const hotel = await makeHotel();
      const bookingId = await booking(alice, hotel);
      const a = await review(alice, bookingId, { rating: 5 }).expect(201);
      await t.http
        .delete(`/api/reviews/${a.body._id}`)
        .set(...asUser(bob))
        .expect(404);
      await t.http
        .delete(`/api/reviews/${a.body._id}`)
        .set(...asUser(alice))
        .expect(204);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: null, ratingCount: 0 });
      await t.http
        .delete(`/api/reviews/${a.body._id}`)
        .set(...asUser(alice))
        .expect(404);
      // After deleting, the stay can be reviewed again.
      await review(alice, bookingId, { rating: 4 }).expect(201);
    });
  });

  describe('GET /api/hotels/:id/reviews (HTL-24) and the hotel page (HTL-02)', () => {
    it('shows the average, the count and the reviews newest first, paginated, without login', async () => {
      const hotel = await makeHotel();
      const ids: string[] = [];
      for (const [i, score] of [5, 3, 4].entries()) {
        const u = await makeUser(`Writer ${i}`);
        const r = await review(u, await booking(u, hotel), { rating: score, text: `Review ${i}` }).expect(201);
        ids.push(r.body._id);
      }
      const page1 = await t.http.get(`/api/hotels/${hotel.hotelId}/reviews?limit=2`).expect(200);
      expect(page1.body).toMatchObject({ ratingAvg: 4, ratingCount: 3, page: 1, limit: 2, total: 3, totalPages: 2 });
      expect(page1.body.items.map((r: { _id: string }) => r._id)).toEqual([ids[2], ids[1]]);
      const page2 = await t.http.get(`/api/hotels/${hotel.hotelId}/reviews?limit=2&page=2`).expect(200);
      expect(page2.body.items.map((r: { _id: string }) => r._id)).toEqual([ids[0]]);

      const pageView = await t.http.get(`/api/hotels/${hotel.hotelId}`).expect(200);
      expect(pageView.body).toMatchObject({ ratingAvg: 4, ratingCount: 3 });
      expect(pageView.body.reviews.map((r: { _id: string }) => r._id)).toEqual([ids[2], ids[1], ids[0]]);
    });

    it('an unrated hotel has ratingAvg null and no reviews; unknown and deactivated hotels are 404', async () => {
      const hotel = await makeHotel();
      const res = await t.http.get(`/api/hotels/${hotel.hotelId}/reviews`).expect(200);
      expect(res.body).toMatchObject({ ratingAvg: null, ratingCount: 0, items: [], total: 0 });
      await t.http.get(`/api/hotels/${new Types.ObjectId()}/reviews`).expect(404);
      await t.http.get('/api/hotels/bad/reviews').expect(400);
      await hotels.updateOne({ _id: hotel.hotelId }, { $set: { isActive: false } });
      await t.http.get(`/api/hotels/${hotel.hotelId}/reviews`).expect(404);
      await t.http
        .get(`/api/hotels/${hotel.hotelId}/reviews`)
        .set(...asUser(admin))
        .expect(200);
    });

    it('a deactivated author is shown as "Deleted user" and the review stays (ACC-12)', async () => {
      const gone = await makeUser('Gone Person');
      const hotel = await makeHotel();
      await review(gone, await booking(gone, hotel), { rating: 4, text: 'Nice' }).expect(201);
      await t.connection.model('User').updateOne({ _id: gone.id }, { $set: { status: AccountStatus.DEACTIVATED } });
      const res = await t.http.get(`/api/hotels/${hotel.hotelId}/reviews`).expect(200);
      expect(res.body.items[0]).toMatchObject({ authorName: 'Deleted user', text: 'Nice' });
    });
  });

  describe('Review moderation handler (GEN-09, GEN-10, A-49)', () => {
    it('reviews can be reported by other users, not by their author', async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const r = await review(alice, await booking(alice, await makeHotel()), { rating: 1, text: 'Spam spam' }).expect(
        201,
      );
      const body = { targetType: 'REVIEW', targetId: r.body._id, reason: 'Spam' };
      await t.http
        .post('/api/reports')
        .set(...asUser(bob))
        .send(body)
        .expect(201);
      expect(
        (
          await t.http
            .post('/api/reports')
            .set(...asUser(alice))
            .send(body)
            .expect(400)
        ).body.code,
      ).toBe('CANNOT_REPORT_OWN_CONTENT');
      const missing = { ...body, targetId: new Types.ObjectId().toString() };
      await t.http
        .post('/api/reports')
        .set(...asUser(bob))
        .send(missing)
        .expect(404);
      const list = await t.http
        .get('/api/admin/reports?targetType=REVIEW')
        .set(...asUser(admin))
        .expect(200);
      expect(list.body.items.find((x: { targetId: string }) => x.targetId === r.body._id).contentPreview).toBe(
        '1/5: Spam spam',
      );
    });

    it('hiding a review removes it from the public list and the average; its author and admins still see it; unhiding restores it', async () => {
      const alice = await makeUser('Alice');
      const bob = await makeUser('Bob');
      const hotel = await makeHotel();
      const bad = await review(alice, await booking(alice, hotel), { rating: 1 }).expect(201);
      await review(bob, await booking(bob, hotel), { rating: 5 }).expect(201);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 3, ratingCount: 2 });

      const hide = await t.http
        .patch(`/api/admin/content/review/${bad.body._id}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      expect(hide.body.changed).toBe(true);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 5, ratingCount: 1 });
      const publicList = await t.http.get(`/api/hotels/${hotel.hotelId}/reviews`).expect(200);
      expect(publicList.body.items.map((r: { _id: string }) => r._id)).not.toContain(bad.body._id);
      const own = await t.http
        .get(`/api/hotels/${hotel.hotelId}/reviews`)
        .set(...asUser(alice))
        .expect(200);
      expect(own.body.items.find((r: { _id: string }) => r._id === bad.body._id)).toMatchObject({ isHidden: true });
      const byAdmin = await t.http
        .get(`/api/hotels/${hotel.hotelId}/reviews`)
        .set(...asUser(admin))
        .expect(200);
      expect(byAdmin.body.items).toHaveLength(2);
      const otherUser = await t.http
        .get(`/api/hotels/${hotel.hotelId}/reviews`)
        .set(...asUser(bob))
        .expect(200);
      expect(otherUser.body.items).toHaveLength(1);

      const again = await t.http
        .patch(`/api/admin/content/review/${bad.body._id}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      expect(again.body.changed).toBe(false);
      await t.http
        .patch(`/api/admin/content/review/${bad.body._id}/hide`)
        .set(...asUser(admin))
        .send({ hidden: false })
        .expect(200);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: 3, ratingCount: 2 });
    });

    it('editing a hidden review keeps it out of the average', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      const r = await review(alice, await booking(alice, hotel), { rating: 2 }).expect(201);
      await t.http
        .patch(`/api/admin/content/review/${r.body._id}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      await t.http
        .patch(`/api/reviews/${r.body._id}`)
        .set(...asUser(alice))
        .send({ rating: 5 })
        .expect(200);
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: null, ratingCount: 0 });
    });

    it('an admin delete removes the review and recalculates the average; a missing review is 404', async () => {
      const alice = await makeUser('Alice');
      const hotel = await makeHotel();
      const r = await review(alice, await booking(alice, hotel), { rating: 2 }).expect(201);
      await t.http
        .delete(`/api/admin/content/review/${r.body._id}`)
        .set(...asUser(admin))
        .expect(200);
      expect(await reviews.exists({ _id: r.body._id })).toBeNull();
      expect(await rating(hotel.hotelId)).toEqual({ ratingAvg: null, ratingCount: 0 });
      await t.http
        .delete(`/api/admin/content/review/${r.body._id}`)
        .set(...asUser(admin))
        .expect(404);
      await t.http
        .patch(`/api/admin/content/review/${new Types.ObjectId()}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(404);
    });
  });
});
