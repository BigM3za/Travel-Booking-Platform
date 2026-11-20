// Owner: Member 8. End-to-end tests for comments (BLG-05, BLG-07) and likes (BLG-06), including the
// concurrency test for "at most one like per user per post". In-memory MongoDB only, never Atlas.
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

function makeUser(email: string, role = Role.USER): AuthUser {
  return { id: new Types.ObjectId().toString(), email, role };
}

describe('Blog comments and likes (BLG-05, BLG-06, BLG-07)', () => {
  let t: TestApp;
  const alice = makeUser('alice@travel.test');
  const bob = makeUser('bob@travel.test');
  const carol = makeUser('carol@travel.test');
  const admin = makeUser('admin@travel.test', Role.ADMIN);

  async function createPost(user: AuthUser, status = 'PUBLISHED') {
    const res = await t.http
      .post('/api/posts')
      .set(...asUser(user))
      .send({ title: 'Post', body: 'Body', status })
      .expect(201);
    return res.body._id as string;
  }

  async function getPost(id: string, user?: AuthUser) {
    const req = t.http.get(`/api/posts/${id}`);
    if (user) req.set(...asUser(user));
    return (await req.expect(200)).body;
  }

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    // Wait for the unique indexes (one like / one report per user per item) before testing them.
    await Promise.all(Object.values(t.connection.models).map((m) => m.init()));
    const now = new Date();
    await t.connection.collection('users').insertMany(
      [
        [alice, 'Alice'],
        [bob, 'Bob'],
        [carol, 'Carol'],
        [admin, 'Admin'],
      ].map(([u, name]) => ({
        _id: new Types.ObjectId((u as AuthUser).id),
        name,
        email: (u as AuthUser).email,
        passwordHash: 'x',
        role: (u as AuthUser).role,
        status: AccountStatus.ACTIVE,
        createdAt: now,
        updatedAt: now,
      })),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  describe('BLG-05: comment on a published post', () => {
    it('adds comments in chronological order and counts them', async () => {
      const postId = await createPost(alice);
      const first = await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(bob))
        .send({ body: '  First!  ' })
        .expect(201);
      expect(first.body).toMatchObject({
        postId,
        body: 'First!',
        isHidden: false,
        author: { id: bob.id, name: 'Bob' },
      });
      await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(carol))
        .send({ body: 'Second' })
        .expect(201);

      const post = await getPost(postId);
      expect(post.comments.map((c: { body: string }) => c.body)).toEqual(['First!', 'Second']);
      expect(post.commentCount).toBe(2);
    });

    it('requires login (401) and the traveller role (403 for admins)', async () => {
      const postId = await createPost(alice);
      await t.http.post(`/api/posts/${postId}/comments`).send({ body: 'Hi' }).expect(401);
      await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(admin))
        .send({ body: 'Hi' })
        .expect(403);
    });

    it('rejects empty and over-long comments (400) and accepts exactly 500 characters', async () => {
      const postId = await createPost(alice);
      for (const body of ['', '   ', 'x'.repeat(501)]) {
        const res = await t.http
          .post(`/api/posts/${postId}/comments`)
          .set(...asUser(bob))
          .send({ body })
          .expect(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
      await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(bob))
        .send({ body: 'x'.repeat(500) })
        .expect(201);
    });

    it('rejects comments on drafts: 404 for other users, 409 for the author', async () => {
      const draftId = await createPost(alice, 'DRAFT');
      await t.http
        .post(`/api/posts/${draftId}/comments`)
        .set(...asUser(bob))
        .send({ body: 'Hi' })
        .expect(404);
      const res = await t.http
        .post(`/api/posts/${draftId}/comments`)
        .set(...asUser(alice))
        .send({ body: 'Hi' })
        .expect(409);
      expect(res.body.code).toBe('POST_NOT_PUBLISHED');
    });

    it('returns 404 for an unknown post', async () => {
      await t.http
        .post(`/api/posts/${new Types.ObjectId().toString()}/comments`)
        .set(...asUser(bob))
        .send({ body: 'Hi' })
        .expect(404);
    });
  });

  describe('BLG-07: edit and delete my own comments', () => {
    it('lets the author edit and delete their comment, and keeps the count right', async () => {
      const postId = await createPost(alice);
      const c = await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(bob))
        .send({ body: 'Typo' })
        .expect(201);
      const edited = await t.http
        .patch(`/api/comments/${c.body._id}`)
        .set(...asUser(bob))
        .send({ body: 'Fixed' })
        .expect(200);
      expect(edited.body.body).toBe('Fixed');

      await t.http
        .delete(`/api/comments/${c.body._id}`)
        .set(...asUser(bob))
        .expect(204);
      const post = await getPost(postId);
      expect(post.comments).toHaveLength(0);
      expect(post.commentCount).toBe(0);
      await t.http
        .delete(`/api/comments/${c.body._id}`)
        .set(...asUser(bob))
        .expect(404);
    });

    it("forbids editing or deleting someone else's comment (403), even for the post author", async () => {
      const postId = await createPost(alice);
      const c = await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(bob))
        .send({ body: 'Mine' })
        .expect(201);
      const edit = await t.http
        .patch(`/api/comments/${c.body._id}`)
        .set(...asUser(alice))
        .send({ body: 'X' })
        .expect(403);
      expect(edit.body.code).toBe('NOT_COMMENT_AUTHOR');
      await t.http
        .delete(`/api/comments/${c.body._id}`)
        .set(...asUser(carol))
        .expect(403);
      expect((await getPost(postId)).comments[0].body).toBe('Mine');
    });

    it('validates the edited body (400) and requires login (401)', async () => {
      const postId = await createPost(alice);
      const c = await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(bob))
        .send({ body: 'Ok' })
        .expect(201);
      await t.http
        .patch(`/api/comments/${c.body._id}`)
        .set(...asUser(bob))
        .send({ body: '' })
        .expect(400);
      await t.http.patch(`/api/comments/${c.body._id}`).send({ body: 'X' }).expect(401);
    });
  });

  describe('BLG-06: like once, unlike, consistent count', () => {
    it('likes, rejects a second like, unlikes, and reports the count', async () => {
      const postId = await createPost(alice);
      const liked = await t.http
        .post(`/api/posts/${postId}/like`)
        .set(...asUser(bob))
        .expect(200);
      expect(liked.body).toEqual({ postId, liked: true, likeCount: 1 });

      const again = await t.http
        .post(`/api/posts/${postId}/like`)
        .set(...asUser(bob))
        .expect(409);
      expect(again.body.code).toBe('ALREADY_LIKED');

      expect((await getPost(postId, bob)).likedByMe).toBe(true);

      const unliked = await t.http
        .delete(`/api/posts/${postId}/like`)
        .set(...asUser(bob))
        .expect(200);
      expect(unliked.body).toEqual({ postId, liked: false, likeCount: 0 });

      const none = await t.http
        .delete(`/api/posts/${postId}/like`)
        .set(...asUser(bob))
        .expect(404);
      expect(none.body.code).toBe('LIKE_NOT_FOUND');
    });

    it('requires login (401) and only works on published posts', async () => {
      const draftId = await createPost(alice, 'DRAFT');
      await t.http.post(`/api/posts/${draftId}/like`).expect(401);
      await t.http
        .post(`/api/posts/${draftId}/like`)
        .set(...asUser(bob))
        .expect(404);
      await t.http
        .post(`/api/posts/${draftId}/like`)
        .set(...asUser(alice))
        .expect(409);
    });

    it('concurrency: 10 parallel likes by the same user give exactly one like', async () => {
      const postId = await createPost(alice);
      const results = await Promise.all(
        Array.from({ length: 10 }, () => t.http.post(`/api/posts/${postId}/like`).set(...asUser(bob))),
      );
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(9);
      expect(await t.connection.collection('likes').countDocuments({ postId: new Types.ObjectId(postId) })).toBe(1);
      expect((await getPost(postId)).likeCount).toBe(1);
    });

    it('concurrency: 8 different users liking at once give a count of exactly 8', async () => {
      const postId = await createPost(alice);
      const users = Array.from({ length: 8 }, (_, i) => makeUser(`fan${i}@travel.test`));
      const results = await Promise.all(users.map((u) => t.http.post(`/api/posts/${postId}/like`).set(...asUser(u))));
      expect(results.every((r) => r.status === 200)).toBe(true);
      const post = await t.connection.collection('posts').findOne({ _id: new Types.ObjectId(postId) });
      expect(post).toMatchObject({ likeCount: 8, interactionScore: 8 });
    });

    it('interactionScore = likes + comments', async () => {
      const postId = await createPost(alice);
      await t.http
        .post(`/api/posts/${postId}/like`)
        .set(...asUser(bob))
        .expect(200);
      await t.http
        .post(`/api/posts/${postId}/comments`)
        .set(...asUser(carol))
        .send({ body: 'Nice' })
        .expect(201);
      const post = await t.connection.collection('posts').findOne({ _id: new Types.ObjectId(postId) });
      expect(post).toMatchObject({ likeCount: 1, commentCount: 1, interactionScore: 2 });
    });
  });
});
