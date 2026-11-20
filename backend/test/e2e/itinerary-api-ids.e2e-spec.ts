// Owner: Member 1 (Team Leader fix, A-61). ITN-01, ITN-25, ITN-26.
// Regression test: an itinerary created through the API (not inserted directly) must be found by Member 5's
// ITN-25 and Member 3's ITN-26 endpoints. Before A-61 the itinerary ObjectId fields compiled to Mixed, so the API
// stored ownerId as a string and both endpoints, which query by ObjectId, answered 404 for the owner.
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { Role } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Itineraries created through the API work with ITN-25 and ITN-26 (A-61)', () => {
  let t: TestApp;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@ids.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@ids.test', role: Role.USER };
  let itineraryId: string;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
    const created = await t.http
      .post('/api/itineraries')
      .set(...asUser(alice))
      .send({ title: 'Dubai week', countries: ['AE'], startDate: '2030-04-01' })
      .expect(201);
    itineraryId = created.body._id;
    await t.http
      .post(`/api/itineraries/${itineraryId}/days`)
      .set(...asUser(alice))
      .send({ cityId: 'dubai' })
      .expect(201);
  });

  afterAll(async () => {
    await t.close();
  });

  it('stores ownerId as an ObjectId', async () => {
    const raw = await t.connection.collection('itineraries').findOne({ _id: new Types.ObjectId(itineraryId) });
    expect(raw?.ownerId).toBeInstanceOf(Types.ObjectId);
    expect(String(raw?.ownerId)).toBe(alice.id);
  });

  it('ITN-25: the owner gets hotels for the city group (not 404)', async () => {
    const res = await t.http
      .get(`/api/itineraries/${itineraryId}/hotels?group=1&guests=2`)
      .set(...asUser(alice))
      .expect(200);
    expect(res.body).toMatchObject({ checkIn: '2030-04-01', checkOut: '2030-04-02' });
  });

  it('ITN-26: the owner gets flights to the first day city (not 404)', async () => {
    const res = await t.http
      .get(`/api/itineraries/${itineraryId}/flights?from=CAI`)
      .set(...asUser(alice))
      .expect(200);
    expect(JSON.stringify(res.body)).toContain('DXB');
  });

  it('another user still gets 404 on both endpoints', async () => {
    await t.http.get(`/api/itineraries/${itineraryId}/hotels?group=1&guests=2`).set(...asUser(bob)).expect(404);
    await t.http.get(`/api/itineraries/${itineraryId}/flights?from=CAI`).set(...asUser(bob)).expect(404);
  });

  it("the owner's own itinerary endpoints still work (ITN-01)", async () => {
    await t.http.get(`/api/itineraries/${itineraryId}`).set(...asUser(alice)).expect(200);
    const mine = await t.http.get('/api/itineraries').set(...asUser(alice)).expect(200);
    expect(mine.body.items.map((i: { _id: string }) => i._id)).toContain(itineraryId);
  });
});
