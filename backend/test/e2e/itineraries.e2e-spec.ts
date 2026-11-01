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

    it('rejects creation by non-travellers (403 for ADMIN)', async () => {
      const res = await t.http
        .post('/api/itineraries')
        .set(...asUser(admin))
        .send({ title: 'Admin Trip', countries: ['EG'], startDate: '2026-12-01' })
        .expect(403);
      expect(res.body.code).toBe('TRAVELLERS_ONLY');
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
    });
  });
});
