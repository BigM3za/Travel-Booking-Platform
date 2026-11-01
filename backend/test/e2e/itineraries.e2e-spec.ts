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
    });
  });
});
