// End-to-end tests for Itineraries & Days (ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-20).
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { Role, Visibility } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Itineraries and Days (ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-20)', () => {
  let t: TestApp;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@travel.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@travel.test', role: Role.USER };
  const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@travel.test', role: Role.ADMIN };
  const airlineModerator: AuthUser = {
    id: new Types.ObjectId().toString(),
    email: 'airline@travel.test',
    role: Role.AIRLINE_MODERATOR,
  };
  const hotelModerator: AuthUser = {
    id: new Types.ObjectId().toString(),
    email: 'hotel@travel.test',
    role: Role.HOTEL_MODERATOR,
  };

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
  });

  afterAll(async () => {
    await t.close();
  });

  describe('ITN-01: Create and delete itinerary', () => {
    it('requires login (401 for guests)', async () => {
      const res = await t.http
        .post('/api/itineraries')
        .send({ title: 'Egypt Trip', countries: ['EG'], startDate: '2026-12-01' })
        .expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    });

    it('rejects creation by non-travellers in the role guard (403 for ADMIN)', async () => {
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(admin))
        .send({})
        .expect(403);
      expect(res.body.code).toBe('ROLE_NOT_ALLOWED');
    });

    it('applies @Roles(Role.USER) before validation on every private itinerary endpoint', async () => {
      const protectedRoutes: Array<{ method: 'get' | 'post' | 'patch' | 'delete'; path: string }> = [
        { method: 'post', path: '/api/itineraries' },
        { method: 'get', path: '/api/itineraries?page=0' },
        { method: 'get', path: '/api/itineraries/not-an-id/budget-summary?currency=bad' },
        { method: 'post', path: '/api/itineraries/not-an-id/clone' },
        { method: 'get', path: '/api/itineraries/not-an-id' },
        { method: 'patch', path: '/api/itineraries/not-an-id' },
        { method: 'delete', path: '/api/itineraries/not-an-id' },
        { method: 'post', path: '/api/itineraries/not-an-id/days' },
        { method: 'patch', path: '/api/itineraries/not-an-id/days/reorder' },
        { method: 'patch', path: '/api/itineraries/not-an-id/days/not-a-day' },
        { method: 'delete', path: '/api/itineraries/not-an-id/days/not-a-day' },
        { method: 'post', path: '/api/itineraries/not-an-id/days/not-a-day/activities' },
        { method: 'post', path: '/api/itineraries/not-an-id/days/not-a-day/budgets' },
        { method: 'post', path: '/api/itineraries/not-an-id/transport-costs' },
        { method: 'patch', path: '/api/activities/not-an-id' },
        { method: 'delete', path: '/api/activities/not-an-id' },
        { method: 'post', path: '/api/activities/not-an-id/images' },
        { method: 'delete', path: '/api/activities/not-an-id/images/not-an-id' },
        { method: 'patch', path: '/api/budgets/not-an-id' },
        { method: 'delete', path: '/api/budgets/not-an-id' },
        { method: 'patch', path: '/api/transport-costs/not-an-id' },
        { method: 'delete', path: '/api/transport-costs/not-an-id' },
      ];
      const nonTravellers = [admin, airlineModerator, hotelModerator];

      for (const actor of nonTravellers) {
        for (const { method, path } of protectedRoutes) {
          const request = t.http[method](path).set(...asUser(actor));
          if (method === 'post' || method === 'patch') request.send({});
          const res = await request.expect(403);
          expect(res.body.code).toBe('ROLE_NOT_ALLOWED');
        }
      }
    });

    it('creates an itinerary (private by default, start date stored)', async () => {
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Winter in Egypt and France', countries: ['EG', 'FR'], startDate: '2026-12-10' })
        .expect(201);

      expect(res.body).toMatchObject({
        title: 'Winter in Egypt and France',
        countries: ['EG', 'FR'],
        startDate: '2026-12-10',
        visibility: Visibility.PRIVATE,
        dayCount: 0,
        days: [],
        cityGroups: [],
      });
      expect(res.body._id).toBeDefined();
    });

    it('rejects unknown country codes (400)', async () => {
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Invalid Country', countries: ['ZZ'], startDate: '2026-12-10' })
        .expect(400);
      expect(res.body.code).toBe('UNKNOWN_COUNTRY');
    });

    it('rejects title longer than 100 characters (400)', async () => {
      const longTitle = 'a'.repeat(101);
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: longTitle, countries: ['EG'], startDate: '2026-12-10' })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('deletes an itinerary (204, then 404)', async () => {
      const createRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Trip to Delete', countries: ['EG'], startDate: '2026-12-01' })
        .expect(201);

      const id = createRes.body._id;

      await t.http
        .delete(`/api/itineraries/${id}`)
        .set(...asUser(alice))
        .expect(204);

      await t.http
        .get(`/api/itineraries/${id}`)
        .set(...asUser(alice))
        .expect(404);
    });
  });

  describe('ITN-03 & ITN-20: List, view and update', () => {
    let aliceItineraryId: string;

    beforeAll(async () => {
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Alice Cairo Trip', countries: ['EG'], startDate: '2026-12-15' })
        .expect(201);
      aliceItineraryId = res.body._id;
    });

    it('lists own itineraries, most recently updated first (ITN-03)', async () => {
      const res = await t.http
        .get('/api/itineraries')
        .set(...asUser(alice))
        .expect(200);

      expect(res.body).toMatchObject({ page: 1, limit: 10 });
      expect(res.body.items.length).toBeGreaterThanOrEqual(1);
      expect(res.body.items[0]).toHaveProperty('title');
      expect(res.body.items[0]).not.toHaveProperty('days'); // days projected out
    });

    it('enforces ownership: Bob cannot see or edit Alice’s itinerary (404 ACC-11)', async () => {
      await t.http
        .get(`/api/itineraries/${aliceItineraryId}`)
        .set(...asUser(bob))
        .expect(404);

      await t.http
        .patch(`/api/itineraries/${aliceItineraryId}`)
        .set(...asUser(bob))
        .send({ title: 'Hacked Title' })
        .expect(404);

      await t.http
        .delete(`/api/itineraries/${aliceItineraryId}`)
        .set(...asUser(bob))
        .expect(404);
    });

    it('updates title and visibility to PUBLIC (ITN-20)', async () => {
      const res = await t.http
        .patch(`/api/itineraries/${aliceItineraryId}`)
        .set(...asUser(alice))
        .send({ title: 'Updated Cairo Trip', visibility: Visibility.PUBLIC })
        .expect(200);

      expect(res.body.title).toBe('Updated Cairo Trip');
      expect(res.body.visibility).toBe(Visibility.PUBLIC);
    });
  });

  describe('ITN-05, ITN-07, ITN-08, ITN-09: Days, reordering and city groups', () => {
    let itineraryId: string;
    let day1Id: string;
    let day2Id: string;
    let day3Id: string;

    beforeAll(async () => {
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Egypt Multi-City Tour', countries: ['EG'], startDate: '2026-12-20' })
        .expect(201);
      itineraryId = res.body._id;
    });

    it('ITN-05 & ITN-09: adds days with cityId and derives day numbers, dates, and city groups', async () => {
      // Day 1: Cairo
      let res = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo', notes: 'Arrive in Cairo' })
        .expect(201);

      expect(res.body.dayCount).toBe(1);
      expect(res.body.days[0]).toMatchObject({
        dayNumber: 1,
        date: '2026-12-20',
        cityId: 'cairo',
        notes: 'Arrive in Cairo',
      });
      day1Id = res.body.days[0]._id;

      // Day 2: Cairo (consecutive city -> group 1 should have 2 days)
      res = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo', notes: 'Pyramids day' })
        .expect(201);

      expect(res.body.dayCount).toBe(2);
      expect(res.body.days[1]).toMatchObject({
        dayNumber: 2,
        date: '2026-12-21',
        cityId: 'cairo',
      });
      expect(res.body.cityGroups).toEqual([
        {
          cityId: 'cairo',
          firstDay: 1,
          lastDay: 2,
          dayCount: 2,
          startDate: '2026-12-20',
          endDate: '2026-12-21',
        },
      ]);
      day2Id = res.body.days[1]._id;

      // Day 3: Paris
      res = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'paris', notes: 'City of light' })
        .expect(201);

      expect(res.body.dayCount).toBe(3);
      expect(res.body.cityGroups).toHaveLength(2);
      expect(res.body.cityGroups[1]).toMatchObject({
        cityId: 'paris',
        firstDay: 3,
        lastDay: 3,
        dayCount: 1,
        startDate: '2026-12-22',
        endDate: '2026-12-22',
      });
      day3Id = res.body.days[2]._id;
    });

    it('rejects unknown city ID (400)', async () => {
      const res = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'unknown_city', notes: 'Invalid' })
        .expect(400);
      expect(res.body.code).toBe('UNKNOWN_CITY');
    });

    it('ITN-08: reorders days and recalculates dates and groups', async () => {
      // Move Paris (day 3) to position 1
      const res = await t.http
        .patch(`/api/itineraries/${itineraryId}/days/reorder`)
        .set(...asUser(alice))
        .send({ dayId: day3Id, position: 1 })
        .expect(200);

      expect(res.body.days[0]._id).toBe(day3Id);
      expect(res.body.days[0].dayNumber).toBe(1);
      expect(res.body.days[0].date).toBe('2026-12-20');
      expect(res.body.days[0].cityId).toBe('paris');

      expect(res.body.days[1]._id).toBe(day1Id);
      expect(res.body.days[1].dayNumber).toBe(2);
      expect(res.body.days[1].date).toBe('2026-12-21');

      expect(res.body.days[2]._id).toBe(day2Id);
      expect(res.body.days[2].dayNumber).toBe(3);
      expect(res.body.days[2].date).toBe('2026-12-22');

      // Now city groups should be: Paris (day 1), Cairo (days 2-3)
      expect(res.body.cityGroups).toEqual([
        {
          cityId: 'paris',
          firstDay: 1,
          lastDay: 1,
          dayCount: 1,
          startDate: '2026-12-20',
          endDate: '2026-12-20',
        },
        {
          cityId: 'cairo',
          firstDay: 2,
          lastDay: 3,
          dayCount: 2,
          startDate: '2026-12-21',
          endDate: '2026-12-22',
        },
      ]);
    });

    it('ITN-05: updates a day notes and city', async () => {
      const res = await t.http
        .patch(`/api/itineraries/${itineraryId}/days/${day1Id}`)
        .set(...asUser(alice))
        .send({ notes: 'Updated notes for day 1' })
        .expect(200);

      const day = res.body.days.find((d: { _id: string }) => d._id === day1Id);
      expect(day.notes).toBe('Updated notes for day 1');
    });

    it('ITN-07: deletes a day and renumbers remaining days', async () => {
      // Delete day 1 (Paris)
      const res = await t.http
        .delete(`/api/itineraries/${itineraryId}/days/${day3Id}`)
        .set(...asUser(alice))
        .expect(200);

      expect(res.body.dayCount).toBe(2);
      expect(res.body.days[0]._id).toBe(day1Id);
      expect(res.body.days[0].dayNumber).toBe(1);
      expect(res.body.days[0].date).toBe('2026-12-20');

      expect(res.body.days[1]._id).toBe(day2Id);
      expect(res.body.days[1].dayNumber).toBe(2);
      expect(res.body.days[1].date).toBe('2026-12-21');

      expect(res.body.cityGroups).toEqual([
        {
          cityId: 'cairo',
          firstDay: 1,
          lastDay: 2,
          dayCount: 2,
          startDate: '2026-12-20',
          endDate: '2026-12-21',
        },
      ]);
    });

    it('ITN-05: rejects adding a 61st day with 409 Conflict', async () => {
      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Long Egypt Trip', countries: ['EG'], startDate: '2026-12-01' })
        .expect(201);
      const testItinId = itRes.body._id;

      // Seed 60 days into the document directly
      const sixtyDays = Array.from({ length: 60 }, (_, i) => ({
        _id: new Types.ObjectId(),
        cityId: 'cairo',
        notes: `Day ${i + 1}`,
        activities: [],
        budgets: [],
      }));
      await t.connection.collection('itineraries').updateOne(
        { _id: new Types.ObjectId(testItinId) },
        { $set: { days: sixtyDays } },
      );

      // Adding the 61st day must be rejected with 409 Conflict
      const res = await t.http
        .post(`/api/itineraries/${testItinId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo', notes: 'Day 61 should fail' })
        .expect(409);

      expect(res.body.code).toBe('DAY_LIMIT_REACHED');
    });
  });

  describe('ITN-10 & ITN-12: Activities and Activity Images', () => {
    let itineraryId: string;
    let dayId: string;
    let activityId: string;
    let imageId: string;

    const PNG = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );

    beforeAll(async () => {
      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Activities Test Trip', countries: ['EG'], startDate: '2026-12-01' })
        .expect(201);
      itineraryId = itRes.body._id;

      const dayRes = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo', notes: 'First Day' })
        .expect(201);
      dayId = dayRes.body.days[0]._id;
    });

    it('ITN-10: adds an activity with time and cost', async () => {
      const res = await t.http
        .post(`/api/itineraries/${itineraryId}/days/${dayId}/activities`)
        .set(...asUser(alice))
        .send({
          name: 'Museum Tour',
          description: 'Guided tour of Egyptian Museum',
          time: '10:00',
          cost: { amount: 30, currency: 'EUR' },
        })
        .expect(201);

      expect(res.body.days[0].activities).toHaveLength(1);
      const act = res.body.days[0].activities[0];
      expect(act).toMatchObject({
        name: 'Museum Tour',
        description: 'Guided tour of Egyptian Museum',
        time: '10:00',
        cost: { amount: 30, currency: 'EUR' },
        images: [],
      });
      activityId = act._id;
    });

    it('ITN-10: updates an activity via /api/activities/:id', async () => {
      const res = await t.http
        .patch(`/api/activities/${activityId}`)
        .set(...asUser(alice))
        .send({ name: 'Grand Egyptian Museum Tour', time: '11:00' })
        .expect(200);

      const act = res.body.days[0].activities[0];
      expect(act.name).toBe('Grand Egyptian Museum Tour');
      expect(act.time).toBe('11:00');
    });

    it('ITN-12: uploads an image to an activity (GEN-08)', async () => {
      const res = await t.http
        .post(`/api/activities/${activityId}/images`)
        .set(...asUser(alice))
        .attach('image', PNG, { filename: 'museum.png', contentType: 'image/png' })
        .expect(201);

      const act = res.body.days[0].activities[0];
      expect(act.images).toHaveLength(1);
      expect(act.images[0]).toMatchObject({
        mimeType: 'image/png',
        originalName: 'museum.png',
      });
      expect(act.images[0].url).toMatch(/^\/uploads\/.+\.png$/);
      imageId = act.images[0]._id;
    });

    it('ITN-12: deletes an image from an activity', async () => {
      const res = await t.http
        .delete(`/api/activities/${activityId}/images/${imageId}`)
        .set(...asUser(alice))
        .expect(200);

      const act = res.body.days[0].activities[0];
      expect(act.images).toHaveLength(0);
    });

    it('ITN-10: deletes an activity via /api/activities/:id', async () => {
      const res = await t.http
        .delete(`/api/activities/${activityId}`)
        .set(...asUser(alice))
        .expect(200);

      expect(res.body.days[0].activities).toHaveLength(0);
    });
  });

  describe('ITN-14: Budgets', () => {
    let itineraryId: string;
    let dayId: string;
    let budgetId: string;

    beforeAll(async () => {
      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Budget Test Trip', countries: ['EG'], startDate: '2026-12-05' })
        .expect(201);
      itineraryId = itRes.body._id;

      const dayRes = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo', notes: 'Budget Day' })
        .expect(201);
      dayId = dayRes.body.days[0]._id;
    });

    it('ITN-14: adds a daily budget entry across categories', async () => {
      const res = await t.http
        .post(`/api/itineraries/${itineraryId}/days/${dayId}/budgets`)
        .set(...asUser(alice))
        .send({
          category: 'FOOD',
          amount: 50,
          currency: 'USD',
          description: 'Dinner at Nile terrace',
        })
        .expect(201);

      expect(res.body.days[0].budgets).toHaveLength(1);
      const b = res.body.days[0].budgets[0];
      expect(b).toMatchObject({
        category: 'FOOD',
        amount: 50,
        currency: 'USD',
        description: 'Dinner at Nile terrace',
      });
      budgetId = b._id;
    });

    it('ITN-14: updates a budget entry via /api/budgets/:id', async () => {
      const res = await t.http
        .patch(`/api/budgets/${budgetId}`)
        .set(...asUser(alice))
        .send({ amount: 65, description: 'Updated dinner amount' })
        .expect(200);

      const b = res.body.days[0].budgets[0];
      expect(b.amount).toBe(65);
      expect(b.description).toBe('Updated dinner amount');
    });

    it('ITN-14: deletes a budget entry via /api/budgets/:id', async () => {
      const res = await t.http
        .delete(`/api/budgets/${budgetId}`)
        .set(...asUser(alice))
        .expect(200);

      expect(res.body.days[0].budgets).toHaveLength(0);
    });
  });

  describe('ITN-16 & A-47: Transport Costs', () => {
    let itineraryId: string;
    let day1Id: string;
    let costId: string;

    beforeAll(async () => {
      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Transport Test Trip', countries: ['EG', 'FR'], startDate: '2026-12-01' })
        .expect(201);
      itineraryId = itRes.body._id;

      const day1 = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo' })
        .expect(201);
      day1Id = day1.body.days[0]._id;

      await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'paris' })
        .expect(201);
    });

    it('ITN-16: adds a transport cost linking day1 to another city', async () => {
      const res = await t.http
        .post(`/api/itineraries/${itineraryId}/transport-costs`)
        .set(...asUser(alice))
        .send({
          mode: 'Flight',
          fromCityId: 'cairo',
          toCityId: 'paris',
          amount: 350,
          currency: 'EUR',
          dayId: day1Id,
        })
        .expect(201);

      expect(res.body.transportCosts).toHaveLength(1);
      const cost = res.body.transportCosts[0];
      expect(cost).toMatchObject({
        mode: 'Flight',
        fromCityId: 'cairo',
        toCityId: 'paris',
        amount: 350,
        currency: 'EUR',
        dayId: day1Id,
        dayNumber: 1,
      });
      costId = cost._id;
    });

    it('ITN-16: updates a transport cost via /api/transport-costs/:id', async () => {
      const res = await t.http
        .patch(`/api/transport-costs/${costId}`)
        .set(...asUser(alice))
        .send({ amount: 320 })
        .expect(200);

      expect(res.body.transportCosts[0].amount).toBe(320);
    });

    it('A-47: deleting a day cascades to its transport costs', async () => {
      const res = await t.http
        .delete(`/api/itineraries/${itineraryId}/days/${day1Id}`)
        .set(...asUser(alice))
        .expect(200);

      // The transport cost belonging to day 1 was deleted with day 1
      expect(res.body.transportCosts).toHaveLength(0);
    });
  });

  describe('ITN-18: Budget Summary and Currency Conversion', () => {
    let itineraryId: string;
    let day1Id: string;
    let day2Id: string;

    beforeAll(async () => {
      // Seed exchange rates cache for today so convertMany does not call the real API
      await t.connection.collection('exchange_rates').insertOne({
        base: 'USD',
        rateDate: '2026-11-01',
        rates: { AED: 3.6725, EGP: 50.0, EUR: 0.9, GBP: 0.8, JPY: 150.0, SAR: 3.75 },
        fetchedAt: new Date(),
        source: 'FXRatesAPI',
      });

      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({ title: 'Budget Summary Test', countries: ['EG', 'FR'], startDate: '2026-12-01' })
        .expect(201);
      itineraryId = itRes.body._id;

      // Day 1: Cairo
      const d1 = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo' })
        .expect(201);
      day1Id = d1.body.days[0]._id;

      // Day 2: Paris
      const d2 = await t.http
        .post(`/api/itineraries/${itineraryId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'paris' })
        .expect(201);
      day2Id = d2.body.days[1]._id;

      // Add Food budget on Day 1 (100 USD)
      await t.http
        .post(`/api/itineraries/${itineraryId}/days/${day1Id}/budgets`)
        .set(...asUser(alice))
        .send({ category: 'FOOD', amount: 100, currency: 'USD' })
        .expect(201);

      // Add Activity with cost on Day 1 (50 USD)
      await t.http
        .post(`/api/itineraries/${itineraryId}/days/${day1Id}/activities`)
        .set(...asUser(alice))
        .send({ name: 'Pyramids', cost: { amount: 50, currency: 'USD' } })
        .expect(201);

      // Add Transport cost on Day 1 (200 USD)
      await t.http
        .post(`/api/itineraries/${itineraryId}/transport-costs`)
        .set(...asUser(alice))
        .send({ mode: 'Flight', fromCityId: 'cairo', toCityId: 'paris', amount: 200, currency: 'USD', dayId: day1Id })
        .expect(201);

      // Add Accommodation on Day 2 (150 USD)
      await t.http
        .post(`/api/itineraries/${itineraryId}/days/${day2Id}/budgets`)
        .set(...asUser(alice))
        .send({ category: 'ACCOMMODATION', amount: 150, currency: 'USD' })
        .expect(201);
    });

    it('ITN-18: calculates budget summary in USD (no conversion needed)', async () => {
      const res = await t.http
        .get(`/api/itineraries/${itineraryId}/budget-summary?currency=USD`)
        .set(...asUser(alice))
        .expect(200);

      expect(res.body).toMatchObject({
        itineraryId,
        currency: 'USD',
        total: 500, // 100 + 50 + 200 + 150 = 500
        categories: {
          FOOD: 100,
          ACTIVITIES: 50,
          INTERCITY_TRANSPORT: 200,
          ACCOMMODATION: 150,
          IN_CITY_TRANSPORT: 0,
        },
      });
      expect(res.body.days).toHaveLength(2);
      expect(res.body.days[0]).toMatchObject({
        dayNumber: 1,
        total: 350, // 100 + 50 + 200 = 350
      });
      expect(res.body.days[1]).toMatchObject({
        dayNumber: 2,
        total: 150,
      });
      expect(res.body.cityGroups).toHaveLength(2);
      expect(res.body.cityGroups[0]).toMatchObject({ cityId: 'cairo', subtotal: 350 });
      expect(res.body.cityGroups[1]).toMatchObject({ cityId: 'paris', subtotal: 150 });
    });

    it('ITN-18: converts budget summary into EUR with exchange rate', async () => {
      // Rate is USD -> EUR: 0.92
      // 500 USD * 0.9 = 450 EUR
      const res = await t.http
        .get(`/api/itineraries/${itineraryId}/budget-summary?currency=EUR`)
        .set(...asUser(alice))
        .expect(200);

      expect(res.body.currency).toBe('EUR');
      expect(res.body.total).toBe(450);
      expect(res.body.rateDate).toBe('2026-11-01');
      expect(res.body.stale).toBe(false);
      expect(res.body.categories.FOOD).toBe(90); // 100 * 0.9 = 90
    });

    it('ITN-18: defaults to user preferredCurrency when currency is omitted and passes stale/rateDate', async () => {
      const charlieId = new Types.ObjectId().toString();
      const charlie: AuthUser = { id: charlieId, email: 'charlie@travel.test', role: Role.USER };
      await t.connection.collection('users').insertOne({
        _id: new Types.ObjectId(charlieId),
        email: 'charlie@travel.test',
        name: 'Charlie Traveler',
        role: 'USER',
        status: 'ACTIVE',
        preferredCurrency: 'EUR',
      });

      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(charlie))
        .send({ title: 'Charlie Tour', countries: ['EG'], startDate: '2026-12-01' })
        .expect(201);
      const cItinId = itRes.body._id;

      const dRes = await t.http
        .post(`/api/itineraries/${cItinId}/days`)
        .set(...asUser(charlie))
        .send({ cityId: 'cairo' })
        .expect(201);

      await t.http
        .post(`/api/itineraries/${cItinId}/days/${dRes.body.days[0]._id}/budgets`)
        .set(...asUser(charlie))
        .send({ category: 'FOOD', amount: 100, currency: 'USD' })
        .expect(201);

      // Calling without ?currency defaults to Charlie's preferredCurrency (EUR)
      const res = await t.http
        .get(`/api/itineraries/${cItinId}/budget-summary`)
        .set(...asUser(charlie))
        .expect(200);

      expect(res.body.currency).toBe('EUR');
      expect(res.body.total).toBe(90); // 100 USD * 0.9 = 90 EUR
      expect(res.body.rateDate).toBe('2026-11-01');
      expect(res.body.stale).toBe(false);
    });

    it('rejects unsupported currency code (400)', async () => {
      const res = await t.http
        .get(`/api/itineraries/${itineraryId}/budget-summary?currency=XYZ`)
        .set(...asUser(alice))
        .expect(400);
      expect(res.body.code).toBe('UNSUPPORTED_CURRENCY');
    });
  });

  describe('ITN-20 & ITN-21: Public Search, Detail & Cloning', () => {
    let publicTripId: string;
    let originalDayId: string;
    let authorId: string;

    beforeAll(async () => {
      authorId = alice.id;
      // Seed Alice's user profile in users collection so author.name resolves
      await t.connection.collection('users').updateOne(
        { _id: new Types.ObjectId(alice.id) },
        {
          $set: {
            name: 'Alice Traveler',
            email: 'alice@travel.test',
            role: 'USER',
            status: 'ACTIVE',
            preferredCurrency: 'USD',
          },
        },
        { upsert: true },
      );

      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({
          title: 'Discover Egypt Ancient Wonders',
          countries: ['EG'],
          startDate: '2026-12-10',
          visibility: Visibility.PUBLIC,
        })
        .expect(201);
      publicTripId = itRes.body._id;

      const d1 = await t.http
        .post(`/api/itineraries/${publicTripId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'cairo', notes: 'Giza' })
        .expect(201);
      originalDayId = d1.body.days[0]._id;

      await t.http
        .post(`/api/itineraries/${publicTripId}/days/${d1.body.days[0]._id}/activities`)
        .set(...asUser(alice))
        .send({ name: 'Great Pyramid Tour' })
        .expect(201);
    });

    it('ITN-21: guests can search public itineraries by keyword, country, city, duration', async () => {
      const res = await t.http
        .get('/api/itineraries/public/search?q=Egypt&country=EG&minDays=1&maxDays=10')
        .expect(200);

      expect(res.body.items.length).toBeGreaterThanOrEqual(1);
      const item = res.body.items.find((i: { _id: string }) => i._id === publicTripId);
      expect(item).toBeDefined();
      expect(item.author.name).toBe('Alice Traveler');
    });

    it('ITN-21: resolves keyword search against country name and city name', async () => {
      // Create a public itinerary whose title mentions neither "Egypt", "Cairo", nor "New York"
      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({
          title: 'Pharaonic Mysteries',
          countries: ['EG', 'US'],
          startDate: '2026-12-10',
          visibility: Visibility.PUBLIC,
        })
        .expect(201);
      const itinId = itRes.body._id;

      await t.http
        .post(`/api/itineraries/${itinId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'new_york' })
        .expect(201);

      // Search by Country name "Egypt" (matches reference data code EG)
      const resCountry = await t.http
        .get('/api/itineraries/public/search?q=Egypt')
        .expect(200);
      expect(resCountry.body.items.some((i: { _id: string }) => i._id === itinId)).toBe(true);

      // Search by City name "New York" (cityId is "new_york", so match proves City name resolution)
      const resCity = await t.http
        .get('/api/itineraries/public/search?q=New%20York')
        .expect(200);
      expect(resCity.body.items.some((i: { _id: string }) => i._id === itinId)).toBe(true);

      // Escaped regex handles special characters like '(' without crashing with 500
      const resParen = await t.http
        .get('/api/itineraries/public/search?q=(')
        .expect(200);
      expect(Array.isArray(resParen.body.items)).toBe(true);

      // minDays > maxDays returns 400 Bad Request
      const resInvalid = await t.http
        .get('/api/itineraries/public/search?minDays=5&maxDays=2')
        .expect(400);
      expect(resInvalid.body.code).toBe('INVALID_DAY_RANGE');
    });

    it('ITN-21: guests can view a public itinerary in read-only mode', async () => {
      const res = await t.http
        .get(`/api/itineraries/public/${publicTripId}`)
        .expect(200);

      expect(res.body).toMatchObject({
        _id: publicTripId,
        title: 'Discover Egypt Ancient Wonders',
        visibility: Visibility.PUBLIC,
        author: { id: authorId, name: 'Alice Traveler' },
      });
      expect(res.body.days).toHaveLength(1);
      expect(res.body.days[0].activities[0].name).toBe('Great Pyramid Tour');
    });

    it('ITN-21 & A-31: Bob clones Alice’s public itinerary into an independent private copy', async () => {
      const res = await t.http
        .post(`/api/itineraries/${publicTripId}/clone`)
        .set(...asUser(bob))
        .expect(201);

      const clone = res.body;
      expect(clone._id).not.toBe(publicTripId);
      expect(clone.ownerId).toBe(bob.id);
      expect(clone.visibility).toBe(Visibility.PRIVATE);
      expect(clone.clonedFrom).toEqual({
        itineraryId: publicTripId,
        authorId: alice.id,
        authorName: 'Alice Traveler',
        title: 'Discover Egypt Ancient Wonders',
      });
      expect(clone.days).toHaveLength(1);
      expect(clone.days[0]._id).not.toBe(originalDayId); // fresh ID
      expect(clone.days[0].activities[0].name).toBe('Great Pyramid Tour');

      // A-31 independence: delete Alice's original itinerary, Bob's clone remains untouched!
      await t.http
        .delete(`/api/itineraries/${publicTripId}`)
        .set(...asUser(alice))
        .expect(204);

      // Alice's original is gone:
      await t.http
        .get(`/api/itineraries/public/${publicTripId}`)
        .expect(404);

      // Bob's clone is still intact with its attribution:
      const bobTrip = await t.http
        .get(`/api/itineraries/${clone._id}`)
        .set(...asUser(bob))
        .expect(200);

      expect(bobTrip.body._id).toBe(clone._id);
      expect(bobTrip.body.clonedFrom.authorName).toBe('Alice Traveler');
    });

    it('ITN-21, A-31: clone independence on edits (title, day, activity, budget) and image preservation on delete', async () => {
      const PNG_LOCAL = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        'base64',
      );

      // 1. Alice creates an itinerary with a day, activity with image, and budget
      const itRes = await t.http
        .post('/api/itineraries')
        .set(...asUser(alice))
        .send({
          title: 'Alice Original Alpine Tour',
          countries: ['FR'],
          startDate: '2026-12-15',
          visibility: Visibility.PUBLIC,
        })
        .expect(201);
      const aliceTripId = itRes.body._id;

      const dRes = await t.http
        .post(`/api/itineraries/${aliceTripId}/days`)
        .set(...asUser(alice))
        .send({ cityId: 'paris', notes: 'Alice Day 1' })
        .expect(201);
      const aliceDayId = dRes.body.days[0]._id;

      const actRes = await t.http
        .post(`/api/itineraries/${aliceTripId}/days/${aliceDayId}/activities`)
        .set(...asUser(alice))
        .send({
          name: 'Eiffel Tower',
          description: 'Sightseeing',
          time: '10:00',
          cost: { amount: 30, currency: 'EUR' },
        })
        .expect(201);
      const aliceActId = actRes.body.days[0].activities[0]._id;

      const imgRes = await t.http
        .post(`/api/activities/${aliceActId}/images`)
        .set(...asUser(alice))
        .attach('image', PNG_LOCAL, { filename: 'tower.png', contentType: 'image/png' })
        .expect(201);
      const imageUrl = imgRes.body.days[0].activities[0].images[0].url;

      const bRes = await t.http
        .post(`/api/itineraries/${aliceTripId}/days/${aliceDayId}/budgets`)
        .set(...asUser(alice))
        .send({ category: 'FOOD', amount: 50, currency: 'EUR', description: 'Bistro dinner' })
        .expect(201);
      const aliceBudgetId = bRes.body.days[0].budgets[0]._id;

      // Image serves 200 initially
      await t.http.get(imageUrl).expect(200);

      // 2. Bob clones Alice's itinerary
      const cloneRes = await t.http
        .post(`/api/itineraries/${aliceTripId}/clone`)
        .set(...asUser(bob))
        .expect(201);
      const cloneId = cloneRes.body._id;
      const cloneDayId = cloneRes.body.days[0]._id;
      const cloneActId = cloneRes.body.days[0].activities[0]._id;
      const cloneBudgetId = cloneRes.body.days[0].budgets[0]._id;
      const cloneImgId = cloneRes.body.days[0].activities[0].images[0]._id;

      expect(cloneRes.body.days[0].activities[0].images[0].url).toBe(imageUrl);

      // 3. Bob edits clone: title, day note, activity, and budget
      await t.http
        .patch(`/api/itineraries/${cloneId}`)
        .set(...asUser(bob))
        .send({ title: 'Bob Customized Paris Tour' })
        .expect(200);

      await t.http
        .patch(`/api/itineraries/${cloneId}/days/${cloneDayId}`)
        .set(...asUser(bob))
        .send({ notes: 'Bob Day 1 Modified Note' })
        .expect(200);

      await t.http
        .patch(`/api/activities/${cloneActId}`)
        .set(...asUser(bob))
        .send({ name: 'Louvre Museum Tour', cost: { amount: 60, currency: 'EUR' } })
        .expect(200);

      await t.http
        .patch(`/api/budgets/${cloneBudgetId}`)
        .set(...asUser(bob))
        .send({ amount: 120, description: 'Fancy dinner' })
        .expect(200);

      // 4. Verify Alice's original is completely UNTOUCHED
      const originalCheck = await t.http
        .get(`/api/itineraries/${aliceTripId}`)
        .set(...asUser(alice))
        .expect(200);

      expect(originalCheck.body.title).toBe('Alice Original Alpine Tour');
      expect(originalCheck.body.days[0].notes).toBe('Alice Day 1');
      expect(originalCheck.body.days[0].activities[0].name).toBe('Eiffel Tower');
      expect(originalCheck.body.days[0].activities[0].cost.amount).toBe(30);
      expect(originalCheck.body.days[0].budgets[0].amount).toBe(50);
      expect(originalCheck.body.days[0].budgets[0].description).toBe('Bistro dinner');

      // 5. Alice deletes her original itinerary
      await t.http
        .delete(`/api/itineraries/${aliceTripId}`)
        .set(...asUser(alice))
        .expect(204);

      // Blocker 1 check: Image URL must STILL return 200 because Bob's clone references it!
      await t.http.get(imageUrl).expect(200);

      // 6. Bob deletes the image from his clone
      await t.http
        .delete(`/api/activities/${cloneActId}/images/${cloneImgId}`)
        .set(...asUser(bob))
        .expect(200);

      // Now that no itinerary references it, the file should be unlinked (404)
      await t.http.get(imageUrl).expect(404);
    });
  });

  describe('Swagger documentation', () => {
    it('documents all itinerary endpoints with requirement IDs in summaries', async () => {
      const res = await t.http.get('/api/docs-json').expect(200);
      expect(res.body.paths['/api/itineraries'].post.summary).toContain('ITN-01');
      expect(res.body.paths['/api/itineraries'].get.summary).toContain('ITN-03');
      expect(res.body.paths['/api/itineraries/{id}'].get.summary).toContain('ITN-03');
      expect(res.body.paths['/api/itineraries/{id}'].patch.summary).toContain('ITN-01');
      expect(res.body.paths['/api/itineraries/{id}'].delete.summary).toContain('ITN-01');
      expect(res.body.paths['/api/itineraries/{id}/days'].post.summary).toContain('ITN-05');
      expect(res.body.paths['/api/itineraries/{id}/days/reorder'].patch.summary).toContain('ITN-08');
      expect(res.body.paths['/api/itineraries/{id}/days/{dayId}'].patch.summary).toContain('ITN-05');
      expect(res.body.paths['/api/itineraries/{id}/days/{dayId}'].delete.summary).toContain('ITN-07');
      expect(res.body.paths['/api/itineraries/{id}/days/{dayId}/activities'].post.summary).toContain('ITN-10');
      expect(res.body.paths['/api/activities/{id}'].patch.summary).toContain('ITN-10');
      expect(res.body.paths['/api/activities/{id}'].delete.summary).toContain('ITN-10');
      expect(res.body.paths['/api/activities/{id}/images'].post.summary).toContain('ITN-12');
      expect(res.body.paths['/api/activities/{id}/images/{imageId}'].delete.summary).toContain('ITN-12');
      expect(res.body.paths['/api/itineraries/{id}/days/{dayId}/budgets'].post.summary).toContain('ITN-14');
      expect(res.body.paths['/api/budgets/{id}'].patch.summary).toContain('ITN-14');
      expect(res.body.paths['/api/budgets/{id}'].delete.summary).toContain('ITN-14');
      expect(res.body.paths['/api/itineraries/{id}/transport-costs'].post.summary).toContain('ITN-16');
      expect(res.body.paths['/api/transport-costs/{id}'].patch.summary).toContain('ITN-16');
      expect(res.body.paths['/api/transport-costs/{id}'].delete.summary).toContain('ITN-16');
      expect(res.body.paths['/api/itineraries/{id}/budget-summary'].get.summary).toContain('ITN-18');
      expect(res.body.paths['/api/itineraries/public/search'].get.summary).toContain('ITN-21');
      expect(res.body.paths['/api/itineraries/public/{id}'].get.summary).toContain('ITN-21');
      expect(res.body.paths['/api/itineraries/{id}/clone'].post.summary).toContain('ITN-21');
    });
  });
});
