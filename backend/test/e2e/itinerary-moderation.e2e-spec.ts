// Owner: Member 7. E2E coverage for itinerary reporting and moderation (GEN-09, GEN-10).
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, Role } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

function makeUser(email: string, role = Role.USER): AuthUser {
  return { id: new Types.ObjectId().toString(), email, role };
}

describe('Itinerary moderation (GEN-09, GEN-10, A-62)', () => {
  let t: TestApp;
  const alice = makeUser('alice@itinerary-moderation.test');
  const bob = makeUser('bob@itinerary-moderation.test');
  const carol = makeUser('carol@itinerary-moderation.test');
  const admin = makeUser('admin@itinerary-moderation.test', Role.ADMIN);

  async function createItinerary(owner: AuthUser, title: string, visibility: 'PUBLIC' | 'PRIVATE' = 'PUBLIC') {
    const res = await t.http
      .post('/api/itineraries')
      .set(...asUser(owner))
      .send({ title, countries: ['EG'], startDate: '2030-04-01', visibility })
      .expect(201);
    return res.body._id as string;
  }

  async function report(user: AuthUser, itineraryId: string, expectedStatus = 201) {
    return t.http
      .post('/api/reports')
      .set(...asUser(user))
      .send({ targetType: 'ITINERARY', targetId: itineraryId, reason: 'Inappropriate itinerary content' })
      .expect(expectedStatus);
  }

  const reports = () => t.connection.collection('reports');
  const audit = () => t.connection.collection('audit_logs');

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
    await Promise.all(Object.values(t.connection.models).map((model) => model.init()));
    const now = new Date();
    await t.connection.collection('users').insertMany(
      (
        [
          [alice, 'Alice'],
          [bob, 'Bob'],
          [carol, 'Carol'],
          [admin, 'Admin'],
        ] as [AuthUser, string][]
      ).map(([user, name]) => ({
        _id: new Types.ObjectId(user.id),
        name,
        email: user.email,
        passwordHash: 'test-only-hash',
        role: user.role,
        status: AccountStatus.ACTIVE,
        createdAt: now,
        updatedAt: now,
      })),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(async () => {
    await Promise.all(
      ['itineraries', 'reports', 'audit_logs'].map((name) => t.connection.collection(name).deleteMany({})),
    );
  });

  it('reports a visible public itinerary once, shows its title to admins, and rejects own/private reports', async () => {
    const itineraryId = await createItinerary(alice, 'Reported Cairo Weekend');
    const privateId = await createItinerary(alice, 'Private Cairo Weekend', 'PRIVATE');

    const created = await report(bob, itineraryId);
    expect(created.body).toMatchObject({
      targetType: 'ITINERARY',
      targetId: itineraryId,
      reason: 'Inappropriate itinerary content',
      status: 'OPEN',
    });
    const duplicate = await report(bob, itineraryId, 409);
    expect(duplicate.body.code).toBe('ALREADY_REPORTED');

    const own = await report(alice, itineraryId, 400);
    expect(own.body.code).toBe('CANNOT_REPORT_OWN_CONTENT');
    const privateReport = await report(bob, privateId, 404);
    expect(privateReport.body.code).toBe('CONTENT_NOT_FOUND');

    const queue = await t.http
      .get('/api/admin/reports?targetType=ITINERARY')
      .set(...asUser(admin))
      .expect(200);
    expect(queue.body.total).toBe(1);
    expect(queue.body.items[0]).toMatchObject({
      targetId: itineraryId,
      contentPreview: 'Reported Cairo Weekend',
      reporter: { id: bob.id, name: 'Bob' },
    });
  });

  it('hides reported itineraries, closes every open report, and preserves owner/admin visibility', async () => {
    const itineraryId = await createItinerary(alice, 'Hidden Cairo Weekend');
    const first = await report(bob, itineraryId);
    await report(carol, itineraryId);

    const result = await t.http
      .patch(`/api/admin/reports/${first.body._id}`)
      .set(...asUser(admin))
      .send({ action: 'HIDE', note: 'Violates the community rules' })
      .expect(200);
    expect(result.body).toMatchObject({
      targetType: 'ITINERARY',
      targetId: itineraryId,
      action: 'CONTENT_HIDDEN',
      changed: true,
      reportsClosed: 2,
    });
    expect(await reports().countDocuments({ targetType: 'ITINERARY', status: 'CONTENT_HIDDEN' })).toBe(2);
    expect(
      await audit().countDocuments({ action: 'CONTENT_HIDDEN', targetType: 'ITINERARY', targetId: itineraryId }),
    ).toBe(1);

    const search = await t.http.get('/api/itineraries/public/search?q=Hidden%20Cairo%20Weekend').expect(200);
    expect(search.body.items.some((item: { _id: string }) => item._id === itineraryId)).toBe(false);
    await t.http.get(`/api/itineraries/public/${itineraryId}`).expect(404);
    await t.http
      .get(`/api/itineraries/public/${itineraryId}`)
      .set(...asUser(bob))
      .expect(404);
    await t.http
      .get(`/api/itineraries/public/${itineraryId}`)
      .set(...asUser(alice))
      .expect(200);
    await t.http
      .get(`/api/itineraries/public/${itineraryId}`)
      .set(...asUser(admin))
      .expect(200);
  });

  it('direct hide and unhide are conditional, visible in public search, and audited once per change', async () => {
    const itineraryId = await createItinerary(alice, 'Direct Moderation Cairo Trip');
    const endpoint = `/api/admin/content/itinerary/${itineraryId}/hide`;

    const hidden = await t.http
      .patch(endpoint)
      .set(...asUser(admin))
      .send({ hidden: true })
      .expect(200);
    expect(hidden.body).toMatchObject({ action: 'CONTENT_HIDDEN', changed: true, reportsClosed: 0 });
    const repeated = await t.http
      .patch(endpoint)
      .set(...asUser(admin))
      .send({ hidden: true })
      .expect(200);
    expect(repeated.body).toMatchObject({ action: 'CONTENT_HIDDEN', changed: false, reportsClosed: 0 });
    expect(
      await audit().countDocuments({ action: 'CONTENT_HIDDEN', targetType: 'ITINERARY', targetId: itineraryId }),
    ).toBe(1);
    await t.http.get(`/api/itineraries/public/${itineraryId}`).expect(404);

    const visible = await t.http
      .patch(endpoint)
      .set(...asUser(admin))
      .send({ hidden: false })
      .expect(200);
    expect(visible.body).toMatchObject({ action: 'CONTENT_UNHIDDEN', changed: true, reportsClosed: 0 });
    expect(
      await audit().countDocuments({ action: 'CONTENT_UNHIDDEN', targetType: 'ITINERARY', targetId: itineraryId }),
    ).toBe(1);
    await t.http.get(`/api/itineraries/public/${itineraryId}`).expect(200);
  });

  it('admin delete closes reports and leaves existing clones independent', async () => {
    const itineraryId = await createItinerary(alice, 'Original Cairo Weekend');
    const clone = await t.http
      .post(`/api/itineraries/${itineraryId}/clone`)
      .set(...asUser(bob))
      .expect(201);
    await report(carol, itineraryId);

    const deleted = await t.http
      .delete(`/api/admin/content/itinerary/${itineraryId}`)
      .set(...asUser(admin))
      .expect(200);
    expect(deleted.body).toMatchObject({
      targetType: 'ITINERARY',
      targetId: itineraryId,
      action: 'CONTENT_DELETED',
      changed: true,
      reportsClosed: 1,
    });
    expect(await t.connection.collection('itineraries').findOne({ _id: new Types.ObjectId(itineraryId) })).toBeNull();
    expect(await reports().findOne({ targetId: new Types.ObjectId(itineraryId) })).toMatchObject({
      status: 'CONTENT_DELETED',
    });
    expect(
      await audit().countDocuments({ action: 'CONTENT_DELETED', targetType: 'ITINERARY', targetId: itineraryId }),
    ).toBe(1);
    await t.http.get(`/api/itineraries/public/${itineraryId}`).expect(404);

    const survivingClone = await t.http
      .get(`/api/itineraries/${clone.body._id}`)
      .set(...asUser(bob))
      .expect(200);
    expect(survivingClone.body).toMatchObject({
      _id: clone.body._id,
      title: 'Original Cairo Weekend',
      clonedFrom: { itineraryId },
    });
  });

  it('non-admins cannot hide or delete itineraries', async () => {
    const itineraryId = await createItinerary(alice, 'Protected Cairo Weekend');
    await t.http
      .patch(`/api/admin/content/itinerary/${itineraryId}/hide`)
      .set(...asUser(bob))
      .send({ hidden: true })
      .expect(403);
    await t.http.delete(`/api/admin/content/itinerary/${itineraryId}`).set(...asUser(bob)).expect(403);
  });
});
