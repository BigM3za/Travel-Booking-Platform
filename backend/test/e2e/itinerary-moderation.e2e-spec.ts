// Owner: Member 7 (written by Member 1 as Team Leader, A-62). GEN-09, GEN-10: reporting and moderating itineraries
// through Member 8's endpoints, with the ITINERARY handler in backend/src/itineraries/itinerary-moderation.ts.
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, Role } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Itinerary moderation (GEN-09, GEN-10, A-62)', () => {
  let t: TestApp;
  let alice: AuthUser;
  let bob: AuthUser;
  let admin: AuthUser;
  let counter = 0;

  async function makeUser(name: string, role = Role.USER): Promise<AuthUser> {
    const email = `${name.toLowerCase()}${++counter}@itnmod.test`;
    const user = await t.connection
      .model('User')
      .create({ name, email, passwordHash: 'x', role, status: AccountStatus.ACTIVE });
    return { id: String(user._id), email, role };
  }

  async function makeItinerary(owner: AuthUser, title: string, visibility: 'PUBLIC' | 'PRIVATE' = 'PUBLIC') {
    const res = await t.http
      .post('/api/itineraries')
      .set(...asUser(owner))
      .send({ title, countries: ['EG'], startDate: '2030-05-01', visibility })
      .expect(201);
    await t.http
      .post(`/api/itineraries/${res.body._id}/days`)
      .set(...asUser(owner))
      .send({ cityId: 'cairo' })
      .expect(201);
    return res.body._id as string;
  }

  const report = (as: AuthUser, targetId: string) =>
    t.http.post('/api/reports').set(...asUser(as)).send({ targetType: 'ITINERARY', targetId, reason: 'Spam' });

  const publicSearchIds = async (q: string) =>
    (await t.http.get(`/api/itineraries/public/search?q=${encodeURIComponent(q)}`).expect(200)).body.items.map(
      (i: { _id: string }) => i._id,
    );

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
    await t.connection.model('Report').init();
    alice = await makeUser('Alice');
    bob = await makeUser('Bob');
    admin = await makeUser('Admin', Role.ADMIN);
  });

  afterAll(async () => {
    await t.close();
  });

  it('GEN-09: another user reports a public itinerary once; the author cannot; admins see a preview', async () => {
    const id = await makeItinerary(alice, 'Nile spam tour');
    await report(bob, id).expect(201);
    await report(bob, id).expect(409);
    expect((await report(alice, id).expect(400)).body.code).toBe('CANNOT_REPORT_OWN_CONTENT');

    const list = await t.http.get('/api/admin/reports?targetType=ITINERARY').set(...asUser(admin)).expect(200);
    const item = list.body.items.find((x: { targetId: string }) => x.targetId === id);
    expect(item.contentPreview).toBe('Nile spam tour (1 days)');
  });

  it('GEN-09: a private or missing itinerary cannot be reported by others (404)', async () => {
    const privateId = await makeItinerary(alice, 'Secret trip', 'PRIVATE');
    await report(bob, privateId).expect(404);
    await report(bob, new Types.ObjectId().toString()).expect(404);
  });

  it('GEN-10: hiding removes it from public search and detail; owner and admin still see it; unhiding restores it', async () => {
    const id = await makeItinerary(alice, 'Hideable Cairo trip');
    expect(await publicSearchIds('Hideable')).toContain(id);

    const hide = await t.http
      .patch(`/api/admin/content/itinerary/${id}/hide`)
      .set(...asUser(admin))
      .send({ hidden: true })
      .expect(200);
    expect(hide.body.changed).toBe(true);
    expect(await publicSearchIds('Hideable')).not.toContain(id);
    await t.http.get(`/api/itineraries/public/${id}`).set(...asUser(bob)).expect(404);
    await t.http.get(`/api/itineraries/public/${id}`).set(...asUser(alice)).expect(200);
    await t.http.get(`/api/itineraries/public/${id}`).set(...asUser(admin)).expect(200);
    await report(bob, id).expect(404);

    const again = await t.http
      .patch(`/api/admin/content/itinerary/${id}/hide`)
      .set(...asUser(admin))
      .send({ hidden: true })
      .expect(200);
    expect(again.body.changed).toBe(false);

    await t.http
      .patch(`/api/admin/content/itinerary/${id}/hide`)
      .set(...asUser(admin))
      .send({ hidden: false })
      .expect(200);
    expect(await publicSearchIds('Hideable')).toContain(id);
  });

  it('GEN-10: resolving a report with HIDE hides the itinerary', async () => {
    const id = await makeItinerary(alice, 'Reported and hidden');
    const created = await report(bob, id).expect(201);
    await t.http
      .patch(`/api/admin/reports/${created.body._id}`)
      .set(...asUser(admin))
      .send({ action: 'HIDE' })
      .expect(200);
    const raw = await t.connection.collection('itineraries').findOne({ _id: new Types.ObjectId(id) });
    expect(raw?.isHidden).toBe(true);
  });

  it('GEN-10: an admin delete removes the itinerary; its clone is unaffected; a second delete is 404', async () => {
    const id = await makeItinerary(alice, 'Deletable trip');
    const clone = await t.http.post(`/api/itineraries/${id}/clone`).set(...asUser(bob)).expect(201);

    await t.http.delete(`/api/admin/content/itinerary/${id}`).set(...asUser(admin)).expect(200);
    expect(await t.connection.collection('itineraries').findOne({ _id: new Types.ObjectId(id) })).toBeNull();
    await t.http.get(`/api/itineraries/${id}`).set(...asUser(alice)).expect(404);
    await t.http.get(`/api/itineraries/${clone.body._id}`).set(...asUser(bob)).expect(200);
    await t.http.delete(`/api/admin/content/itinerary/${id}`).set(...asUser(admin)).expect(404);
  });

  it('non-admins cannot hide or delete itineraries (403)', async () => {
    const id = await makeItinerary(alice, 'Protected trip');
    await t.http
      .patch(`/api/admin/content/itinerary/${id}/hide`)
      .set(...asUser(bob))
      .send({ hidden: true })
      .expect(403);
    await t.http.delete(`/api/admin/content/itinerary/${id}`).set(...asUser(bob)).expect(403);
  });
});
