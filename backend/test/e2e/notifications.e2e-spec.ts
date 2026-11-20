// GEN-01: in-app notifications. The logged-in user comes from Member 2's guard via @CurrentUser();
// this suite uses the test-only fakeAuth option; notifications-auth.e2e-spec.ts runs the real guard.
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { Role } from '../../src/common/enums';
import { NotificationsService } from '../../src/notifications/notifications.service';
import { NotificationType } from '../../src/notifications/schemas/notification.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Notifications (GEN-01)', () => {
  let t: TestApp;
  let notifications: NotificationsService;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@travel.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@travel.test', role: Role.USER };
  let aliceFirstId: string;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    notifications = t.app.get(NotificationsService);
    for (const n of [1, 2, 3]) {
      await notifications.notify({
        userId: alice.id,
        type: NotificationType.BOOKING_CONFIRMED,
        title: `Booking ${n} confirmed`,
        message: `Reference FB-00000${n}`,
        link: { resourceType: 'FLIGHT_BOOKING', resourceId: new Types.ObjectId().toString() },
      });
    }
    await notifications.notify({ userId: bob.id, type: NotificationType.ACCOUNT_SUSPENDED, title: 'Suspended', message: 'x' });
    const page = await notifications.listForUser(alice.id, { page: 1, limit: 10, sort: 'createdAt' });
    aliceFirstId = String((page.items[0] as unknown as { _id: Types.ObjectId })._id);
  });

  afterAll(async () => {
    await t.close();
  });

  it('requires login: 401 in the standard error shape without a user', async () => {
    const res = await t.http.get('/api/notifications').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED', message: expect.any(String), path: '/api/notifications' });
    await t.http.patch(`/api/notifications/${aliceFirstId}/read`).expect(401);
  });

  it("lists only the user's own notifications, newest first, with the unread count", async () => {
    const res = await t.http.get('/api/notifications').set(...asUser(alice)).expect(200);
    expect(res.body).toMatchObject({ page: 1, limit: 10, total: 3, totalPages: 1, unreadCount: 3 });
    expect(res.body.items.map((n: { title: string }) => n.title)).toEqual([
      'Booking 3 confirmed',
      'Booking 2 confirmed',
      'Booking 1 confirmed',
    ]);
    expect(res.body.items[0]).toMatchObject({ type: 'BOOKING_CONFIRMED', readAt: null, userId: alice.id });
    expect(res.body.items[0]).not.toHaveProperty('__v');
  });

  it('marks a notification as read; marking it again keeps the first readAt', async () => {
    const first = await t.http.patch(`/api/notifications/${aliceFirstId}/read`).set(...asUser(alice)).expect(200);
    expect(first.body.readAt).toEqual(expect.any(String));
    const second = await t.http.patch(`/api/notifications/${aliceFirstId}/read`).set(...asUser(alice)).expect(200);
    expect(second.body.readAt).toBe(first.body.readAt);

    const list = await t.http.get('/api/notifications').set(...asUser(alice)).expect(200);
    expect(list.body.unreadCount).toBe(2);
  });

  it('filters by unread', async () => {
    const unread = await t.http.get('/api/notifications?unread=true').set(...asUser(alice)).expect(200);
    expect(unread.body.total).toBe(2);
    const read = await t.http.get('/api/notifications?unread=false').set(...asUser(alice)).expect(200);
    expect(read.body.items.map((n: { _id: string }) => n._id)).toEqual([aliceFirstId]);
    await t.http.get('/api/notifications?unread=maybe').set(...asUser(alice)).expect(400);
  });

  it("returns 404 for another user's notification, exactly like a missing one (ACC-11)", async () => {
    const res = await t.http.patch(`/api/notifications/${aliceFirstId}/read`).set(...asUser(bob)).expect(404);
    expect(res.body.code).toBe('NOTIFICATION_NOT_FOUND');
    await t.http.patch(`/api/notifications/${new Types.ObjectId()}/read`).set(...asUser(bob)).expect(404);
    const bobs = await t.http.get('/api/notifications').set(...asUser(bob)).expect(200);
    expect(bobs.body).toMatchObject({ total: 1, unreadCount: 1 });
  });

  it('rejects a malformed id with a field-level 400', async () => {
    const res = await t.http.patch('/api/notifications/not-an-id/read').set(...asUser(alice)).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED', details: [{ field: 'id', messages: ['id must be a mongodb id'] }] });
  });

  it('notifyMany sends one notification per distinct user (e.g. every passenger of a cancelled flight)', async () => {
    const carol = new Types.ObjectId().toString();
    await notifications.notifyMany([carol, carol, bob.id], {
      type: NotificationType.FLIGHT_CANCELLED,
      title: 'Flight cancelled',
      message: 'SPX101 on 12 Nov was cancelled. You will get a full refund.',
    });
    const carolPage = await notifications.listForUser(carol, { page: 1, limit: 10 });
    expect(carolPage.total).toBe(1);
    const bobPage = await notifications.listForUser(bob.id, { page: 1, limit: 10 });
    expect(bobPage.unreadCount).toBe(2);
  });

  it('documents both endpoints in Swagger with GEN-01 summaries and cookie auth', async () => {
    const res = await t.http.get('/api/docs-json').expect(200);
    expect(res.body.paths['/api/notifications'].get.summary).toBe('GEN-01: List my notifications and unread count');
    expect(res.body.paths['/api/notifications/{id}/read'].patch.summary).toBe('GEN-01: Mark a notification as read');
    expect(res.body.paths['/api/notifications'].get.security).toEqual([{ cookie: [] }]);
  });
});
