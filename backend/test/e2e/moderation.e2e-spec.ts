// Owner: Member 8. End-to-end tests for reports (GEN-09) and admin moderation (GEN-10), including the audit log
// entries (GEN-07, A-33). In-memory MongoDB only, never Atlas.
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

function makeUser(email: string, role = Role.USER): AuthUser {
  return { id: new Types.ObjectId().toString(), email, role };
}

describe('Reports and moderation (GEN-09, GEN-10, GEN-07)', () => {
  let t: TestApp;
  const alice = makeUser('alice@travel.test');
  const bob = makeUser('bob@travel.test');
  const carol = makeUser('carol@travel.test');
  const admin = makeUser('admin@travel.test', Role.ADMIN);
  const moderator = makeUser('mod@travel.test', Role.HOTEL_MODERATOR);

  const reports = () => t.connection.collection('reports');
  const audit = () => t.connection.collection('audit_logs');

  async function createPost(user: AuthUser, status = 'PUBLISHED') {
    const res = await t.http
      .post('/api/posts')
      .set(...asUser(user))
      .send({ title: 'Cheap watches here', body: 'Buy now', status })
      .expect(201);
    return res.body._id as string;
  }

  async function comment(postId: string, user: AuthUser, body = 'Spam comment') {
    const res = await t.http
      .post(`/api/posts/${postId}/comments`)
      .set(...asUser(user))
      .send({ body })
      .expect(201);
    return res.body._id as string;
  }

  async function report(user: AuthUser, targetType: string, targetId: string, expected = 201) {
    return t.http
      .post('/api/reports')
      .set(...asUser(user))
      .send({ targetType, targetId, reason: 'Spam' })
      .expect(expected);
  }

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    // Wait for the unique indexes (one like / one report per user per item) before testing them.
    await Promise.all(Object.values(t.connection.models).map((m) => m.init()));
    const now = new Date();
    await t.connection.collection('users').insertMany(
      (
        [
          [alice, 'Alice'],
          [bob, 'Bob'],
          [carol, 'Carol'],
          [admin, 'Admin'],
        ] as [AuthUser, string][]
      ).map(([u, name]) => ({
        _id: new Types.ObjectId(u.id),
        name,
        email: u.email,
        passwordHash: 'x',
        role: u.role,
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
    for (const name of ['posts', 'comments', 'likes', 'reports', 'audit_logs']) {
      await t.connection.collection(name).deleteMany({});
    }
  });

  describe('GEN-09: report content once per item', () => {
    it('reports a post with a reason, and refuses a second report by the same user (409)', async () => {
      const postId = await createPost(alice);
      const res = await report(bob, 'post', postId);
      expect(res.body).toMatchObject({ targetType: 'POST', targetId: postId, reason: 'Spam', status: 'OPEN' });

      const again = await report(bob, 'POST', postId, 409);
      expect(again.body.code).toBe('ALREADY_REPORTED');
      await report(carol, 'POST', postId); // another user may report the same item
      expect(await reports().countDocuments()).toBe(2);
    });

    it('reports a comment', async () => {
      const postId = await createPost(alice);
      const commentId = await comment(postId, bob);
      const res = await report(carol, 'COMMENT', commentId);
      expect(res.body.targetType).toBe('COMMENT');
    });

    it('concurrency: 5 parallel reports by one user on one item give exactly one report', async () => {
      const postId = await createPost(alice);
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          t.http
            .post('/api/reports')
            .set(...asUser(bob))
            .send({ targetType: 'POST', targetId: postId, reason: 'Spam' }),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect(await reports().countDocuments()).toBe(1);
    });

    it('requires a reason (400), login (401) and the traveller role (403)', async () => {
      const postId = await createPost(alice);
      const noReason = await t.http
        .post('/api/reports')
        .set(...asUser(bob))
        .send({ targetType: 'POST', targetId: postId, reason: '  ' })
        .expect(400);
      expect(noReason.body.code).toBe('VALIDATION_FAILED');
      await t.http.post('/api/reports').send({ targetType: 'POST', targetId: postId, reason: 'x' }).expect(401);
      await t.http
        .post('/api/reports')
        .set(...asUser(admin))
        .send({ targetType: 'POST', targetId: postId, reason: 'x' })
        .expect(403);
    });

    it('rejects unknown types (400), unknown or invisible content (404) and your own content (400)', async () => {
      const postId = await createPost(alice);
      await t.http
        .post('/api/reports')
        .set(...asUser(bob))
        .send({ targetType: 'HOTEL', targetId: postId, reason: 'x' })
        .expect(400);
      const missing = await report(bob, 'POST', new Types.ObjectId().toString(), 404);
      expect(missing.body.code).toBe('CONTENT_NOT_FOUND');
      const draftId = await createPost(alice, 'DRAFT');
      await report(bob, 'POST', draftId, 404);
      const own = await report(alice, 'POST', postId, 400);
      expect(own.body.code).toBe('CANNOT_REPORT_OWN_CONTENT');
    });

    it('answers 404 for an itinerary that does not exist (the ITINERARY handler is registered, A-62)', async () => {
      const res = await report(bob, 'ITINERARY', new Types.ObjectId().toString(), 404);
      expect(res.body.code).toBe('CONTENT_NOT_FOUND');
    });

    it('answers 404 for a review that does not exist (the REVIEW handler is registered by Member 5)', async () => {
      const res = await report(bob, 'REVIEW', new Types.ObjectId().toString(), 404);
      expect(res.body.code).toBe('CONTENT_NOT_FOUND');
    });
  });

  describe('GEN-10: admin report queue', () => {
    it('lists open reports with reporter and content preview, filterable by type; admins only', async () => {
      const postId = await createPost(alice);
      const commentId = await comment(postId, bob, 'Visit my shop');
      await report(bob, 'POST', postId);
      await report(carol, 'COMMENT', commentId);

      const res = await t.http
        .get('/api/admin/reports')
        .set(...asUser(admin))
        .expect(200);
      expect(res.body.total).toBe(2);
      const postReport = res.body.items.find((r: { targetType: string }) => r.targetType === 'POST');
      expect(postReport).toMatchObject({
        reporter: { id: bob.id, name: 'Bob' },
        contentPreview: 'Cheap watches here',
        status: 'OPEN',
      });

      const comments = await t.http
        .get('/api/admin/reports?targetType=comment')
        .set(...asUser(admin))
        .expect(200);
      expect(comments.body.items.map((r: { contentPreview: string }) => r.contentPreview)).toEqual(['Visit my shop']);

      await t.http
        .get('/api/admin/reports')
        .set(...asUser(bob))
        .expect(403);
      await t.http
        .get('/api/admin/reports')
        .set(...asUser(moderator))
        .expect(403);
      await t.http.get('/api/admin/reports').expect(401);
    });

    it('dismisses a report: closed, content untouched, audit-logged, and cannot be resolved twice', async () => {
      const postId = await createPost(alice);
      const r = await report(bob, 'POST', postId);
      const res = await t.http
        .patch(`/api/admin/reports/${r.body._id}`)
        .set(...asUser(admin))
        .send({ action: 'DISMISS', note: 'Not spam' })
        .expect(200);
      expect(res.body).toMatchObject({ action: 'REPORT_DISMISSED', reportsClosed: 1 });

      expect(await reports().findOne({})).toMatchObject({ status: 'DISMISSED', resolutionNote: 'Not spam' });
      await t.http.get(`/api/posts/${postId}`).expect(200);
      expect(await audit().findOne({ action: 'REPORT_DISMISSED' })).toMatchObject({
        actorId: new Types.ObjectId(admin.id),
        targetType: 'POST',
        targetId: postId,
      });

      const again = await t.http
        .patch(`/api/admin/reports/${r.body._id}`)
        .set(...asUser(admin))
        .send({ action: 'HIDE' })
        .expect(409);
      expect(again.body.code).toBe('REPORT_ALREADY_RESOLVED');
      const open = await t.http
        .get('/api/admin/reports')
        .set(...asUser(admin))
        .expect(200);
      expect(open.body.total).toBe(0);
      const dismissed = await t.http
        .get('/api/admin/reports?status=DISMISSED')
        .set(...asUser(admin))
        .expect(200);
      expect(dismissed.body.total).toBe(1);
    });

    it('hides reported content: every open report about it closes, it disappears for others but not for the author', async () => {
      const postId = await createPost(alice);
      const r1 = await report(bob, 'POST', postId);
      await report(carol, 'POST', postId);

      const res = await t.http
        .patch(`/api/admin/reports/${r1.body._id}`)
        .set(...asUser(admin))
        .send({ action: 'HIDE' })
        .expect(200);
      expect(res.body).toMatchObject({ action: 'CONTENT_HIDDEN', reportsClosed: 2 });
      expect(await reports().countDocuments({ status: 'CONTENT_HIDDEN' })).toBe(2);

      await t.http.get(`/api/posts/${postId}`).expect(404);
      await t.http
        .get(`/api/posts/${postId}`)
        .set(...asUser(bob))
        .expect(404);
      await t.http
        .get(`/api/posts/${postId}`)
        .set(...asUser(alice))
        .expect(200);
      await t.http
        .get(`/api/posts/${postId}`)
        .set(...asUser(admin))
        .expect(200);
      expect((await t.http.get('/api/posts').expect(200)).body.total).toBe(0);
      expect(await audit().countDocuments({ action: 'CONTENT_HIDDEN' })).toBe(1);
    });

    it('deletes reported content through the report: the post, its comments and likes are gone', async () => {
      const postId = await createPost(alice);
      const commentId = await comment(postId, bob);
      await report(carol, 'COMMENT', commentId);
      const r = await report(bob, 'POST', postId);

      const res = await t.http
        .patch(`/api/admin/reports/${r.body._id}`)
        .set(...asUser(admin))
        .send({ action: 'DELETE', note: 'Advertising' })
        .expect(200);
      expect(res.body).toMatchObject({ action: 'CONTENT_DELETED' });
      await t.http
        .get(`/api/posts/${postId}`)
        .set(...asUser(admin))
        .expect(404);
      expect(await t.connection.collection('comments').countDocuments()).toBe(0);
      // The comment's report is closed too, so nothing open points at deleted content.
      expect(await reports().countDocuments({ status: 'OPEN' })).toBe(0);
      expect(await audit().findOne({ action: 'CONTENT_DELETED' })).toMatchObject({
        targetId: postId,
        details: expect.objectContaining({ note: 'Advertising', preview: 'Cheap watches here' }),
      });
    });

    it('validates the action (400) and returns 404 for an unknown report', async () => {
      await t.http
        .patch(`/api/admin/reports/${new Types.ObjectId().toString()}`)
        .set(...asUser(admin))
        .send({ action: 'DISMISS' })
        .expect(404);
      const postId = await createPost(alice);
      const r = await report(bob, 'POST', postId);
      await t.http
        .patch(`/api/admin/reports/${r.body._id}`)
        .set(...asUser(admin))
        .send({ action: 'BAN' })
        .expect(400);
    });
  });

  describe('GEN-10: direct hide and delete', () => {
    it('hides and unhides a post directly; both are audit-logged', async () => {
      const postId = await createPost(alice);
      const hide = await t.http
        .patch(`/api/admin/content/post/${postId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      expect(hide.body).toMatchObject({
        targetType: 'POST',
        targetId: postId,
        action: 'CONTENT_HIDDEN',
        changed: true,
      });
      await t.http.get(`/api/posts/${postId}`).expect(404);

      await t.http
        .patch(`/api/admin/content/POST/${postId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: false })
        .expect(200);
      await t.http.get(`/api/posts/${postId}`).expect(200);
      expect((await audit().find({}).toArray()).map((a) => a.action).sort()).toEqual([
        'CONTENT_HIDDEN',
        'CONTENT_UNHIDDEN',
      ]);
    });

    it('hiding something already hidden changes nothing and writes no second audit entry', async () => {
      const postId = await createPost(alice);
      await t.http
        .patch(`/api/admin/content/post/${postId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      const again = await t.http
        .patch(`/api/admin/content/post/${postId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      expect(again.body).toMatchObject({ action: 'CONTENT_HIDDEN', changed: false, reportsClosed: 0 });
      expect(await audit().countDocuments({ action: 'CONTENT_HIDDEN' })).toBe(1);
    });

    it('concurrency: 5 admins hiding the same post at once give exactly one change and one audit entry', async () => {
      const postId = await createPost(alice);
      const admins = Array.from({ length: 5 }, (_, i) => makeUser(`admin${i}@travel.test`, Role.ADMIN));
      const results = await Promise.all(
        admins.map((a) =>
          t.http
            .patch(`/api/admin/content/post/${postId}/hide`)
            .set(...asUser(a))
            .send({ hidden: true }),
        ),
      );
      expect(results.every((r) => r.status === 200)).toBe(true);
      expect(results.filter((r) => r.body.changed === true)).toHaveLength(1);
      expect(await audit().countDocuments({ action: 'CONTENT_HIDDEN', targetId: postId })).toBe(1);
    });

    it('concurrency: 5 admins hiding the same comment at once lower the comment count once', async () => {
      const postId = await createPost(alice);
      const commentId = await comment(postId, bob, 'Rude');
      await comment(postId, carol, 'Nice');
      const admins = Array.from({ length: 5 }, (_, i) => makeUser(`cadmin${i}@travel.test`, Role.ADMIN));
      const results = await Promise.all(
        admins.map((a) =>
          t.http
            .patch(`/api/admin/content/comment/${commentId}/hide`)
            .set(...asUser(a))
            .send({ hidden: true }),
        ),
      );
      expect(results.every((r) => r.status === 200)).toBe(true);
      expect(results.filter((r) => r.body.changed === true)).toHaveLength(1);
      expect((await t.http.get(`/api/posts/${postId}`).expect(200)).body.commentCount).toBe(1);
      expect(await audit().countDocuments({ action: 'CONTENT_HIDDEN', targetId: commentId })).toBe(1);
    });

    it('hiding a comment hides it from others and lowers the comment count; unhiding restores it', async () => {
      const postId = await createPost(alice);
      const commentId = await comment(postId, bob, 'Rude');
      await comment(postId, carol, 'Nice');

      await t.http
        .patch(`/api/admin/content/comment/${commentId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);
      // Hiding twice must not lower the count twice.
      await t.http
        .patch(`/api/admin/content/comment/${commentId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(200);

      const guest = await t.http.get(`/api/posts/${postId}`).expect(200);
      expect(guest.body.comments.map((c: { body: string }) => c.body)).toEqual(['Nice']);
      expect(guest.body.commentCount).toBe(1);
      const author = await t.http
        .get(`/api/posts/${postId}`)
        .set(...asUser(bob))
        .expect(200);
      expect(author.body.comments.map((c: { body: string }) => c.body)).toEqual(['Rude', 'Nice']);

      await t.http
        .patch(`/api/admin/content/comment/${commentId}/hide`)
        .set(...asUser(admin))
        .send({ hidden: false })
        .expect(200);
      expect((await t.http.get(`/api/posts/${postId}`).expect(200)).body.commentCount).toBe(2);
    });

    it('deletes a comment directly and keeps the counters right', async () => {
      const postId = await createPost(alice);
      const commentId = await comment(postId, bob);
      await t.http
        .delete(`/api/admin/content/comment/${commentId}`)
        .set(...asUser(admin))
        .expect(200);
      const post = await t.http.get(`/api/posts/${postId}`).expect(200);
      expect(post.body).toMatchObject({ commentCount: 0, comments: [] });
      expect(await audit().countDocuments({ action: 'CONTENT_DELETED', targetType: 'COMMENT' })).toBe(1);
    });

    it('returns 404 for missing content (itineraries included, A-62), 400 for a bad type or id, and 403 for non-admins', async () => {
      const missing = new Types.ObjectId().toString();
      await t.http
        .delete(`/api/admin/content/post/${missing}`)
        .set(...asUser(admin))
        .expect(404);
      await t.http
        .patch(`/api/admin/content/comment/${missing}/hide`)
        .set(...asUser(admin))
        .send({ hidden: true })
        .expect(404);
      await t.http
        .delete(`/api/admin/content/hotel/${missing}`)
        .set(...asUser(admin))
        .expect(400);
      await t.http
        .delete('/api/admin/content/post/not-an-id')
        .set(...asUser(admin))
        .expect(400);
      await t.http
        .patch(`/api/admin/content/post/${missing}/hide`)
        .set(...asUser(admin))
        .send({})
        .expect(400);
      const postId = await createPost(alice);
      await t.http
        .delete(`/api/admin/content/post/${postId}`)
        .set(...asUser(alice))
        .expect(403);
      await t.http
        .delete(`/api/admin/content/review/${missing}`)
        .set(...asUser(admin))
        .expect(404);
      await t.http
        .delete(`/api/admin/content/itinerary/${missing}`)
        .set(...asUser(admin))
        .expect(404);
      expect(await audit().countDocuments()).toBe(0);
    });

    it('an author deleting their own reported post closes the open reports about it', async () => {
      const postId = await createPost(alice);
      await report(bob, 'POST', postId);
      await t.http
        .delete(`/api/posts/${postId}`)
        .set(...asUser(alice))
        .expect(204);
      expect(await reports().findOne({})).toMatchObject({ status: 'CONTENT_DELETED' });
    });
  });
});
