// Owner: Member 8. End-to-end tests for posts: BLG-01, BLG-02, BLG-03, BLG-04, BLG-08 (tags on posts),
// GEN-10 (hidden posts) and A-50 (deactivated authors). In-memory MongoDB only, never Atlas.
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Blog posts (BLG-01, BLG-02, BLG-03, BLG-04, BLG-08)', () => {
  let t: TestApp;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@travel.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@travel.test', role: Role.USER };
  const gone: AuthUser = { id: new Types.ObjectId().toString(), email: 'gone@travel.test', role: Role.USER };
  const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@travel.test', role: Role.ADMIN };

  const users = () => t.connection.collection('users');
  const posts = () => t.connection.collection('posts');

  async function createPost(user: AuthUser, body: Record<string, unknown>) {
    const res = await t.http
      .post('/api/posts')
      .set(...asUser(user))
      .send(body)
      .expect(201);
    return res.body as { _id: string } & Record<string, unknown>;
  }

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    const now = new Date();
    await users().insertMany(
      [
        [alice, 'Alice Traveller', AccountStatus.ACTIVE],
        [bob, 'Bob Explorer', AccountStatus.ACTIVE],
        [gone, 'Gone Person', AccountStatus.DEACTIVATED],
        [admin, 'Admin', AccountStatus.ACTIVE],
      ].map(([u, name, status]) => {
        const user = u as AuthUser;
        return {
          _id: new Types.ObjectId(user.id),
          name,
          email: user.email,
          passwordHash: 'x',
          role: user.role,
          status,
          createdAt: now,
          updatedAt: now,
        };
      }),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(async () => {
    await posts().deleteMany({});
    await t.connection.collection('comments').deleteMany({});
    await t.connection.collection('likes').deleteMany({});
  });

  describe('BLG-01: create a post', () => {
    it('requires login (401 for guests)', async () => {
      const res = await t.http.post('/api/posts').send({ title: 'T', body: 'B' }).expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    });

    it('is for registered travellers only (403 for admins, A-800)', async () => {
      const res = await t.http
        .post('/api/posts')
        .set(...asUser(admin))
        .send({ title: 'T', body: 'B' })
        .expect(403);
      expect(res.body.code).toBe('ROLE_NOT_ALLOWED');
    });

    it('saves a draft by default', async () => {
      const post = await createPost(alice, { title: '  Luxor notes ', body: 'Draft body' });
      expect(post).toMatchObject({
        title: 'Luxor notes',
        body: 'Draft body',
        status: 'DRAFT',
        publishedAt: null,
        tags: [],
        images: [],
        likeCount: 0,
        commentCount: 0,
        isHidden: false,
        authorId: alice.id,
      });
    });

    it('publishes immediately with status PUBLISHED and sets publishedAt', async () => {
      const post = await createPost(alice, { title: 'Luxor', body: 'Body', status: 'PUBLISHED' });
      expect(post.status).toBe('PUBLISHED');
      expect(post.publishedAt).toEqual(expect.any(String));
    });

    it('requires title and body (400)', async () => {
      const res = await t.http
        .post('/api/posts')
        .set(...asUser(alice))
        .send({ title: '   ' })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      const fields = res.body.details.map((d: { field: string }) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['title', 'body']));
    });

    it('rejects unknown fields such as authorId or likeCount (400)', async () => {
      const res = await t.http
        .post('/api/posts')
        .set(...asUser(alice))
        .send({ title: 'T', body: 'B', likeCount: 99, authorId: bob.id })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('rejects an invalid status (400)', async () => {
      await t.http
        .post('/api/posts')
        .set(...asUser(alice))
        .send({ title: 'T', body: 'B', status: 'LIVE' })
        .expect(400);
    });
  });

  describe('BLG-08: tags on create and edit', () => {
    it('normalizes tags: trimmed, lowercase, no duplicates', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B', tags: [' Egypt', 'egypt', 'NILE '] });
      expect(post.tags).toEqual(['egypt', 'nile']);
    });

    it('rejects more than 5 tags (400)', async () => {
      const res = await t.http
        .post('/api/posts')
        .set(...asUser(alice))
        .send({ title: 'T', body: 'B', tags: ['a', 'b', 'c', 'd', 'e', 'f'] })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('rejects a tag longer than 30 characters (400) and accepts exactly 30', async () => {
      await t.http
        .post('/api/posts')
        .set(...asUser(alice))
        .send({ title: 'T', body: 'B', tags: ['x'.repeat(31)] })
        .expect(400);
      await createPost(alice, { title: 'T', body: 'B', tags: ['x'.repeat(30)] });
    });

    it('rejects empty tags (400)', async () => {
      await t.http
        .post('/api/posts')
        .set(...asUser(alice))
        .send({ title: 'T', body: 'B', tags: ['  '] })
        .expect(400);
    });

    it('lets the author replace the tags later', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B', tags: ['egypt'] });
      const res = await t.http
        .patch(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .send({ tags: ['Cairo', 'food'] })
        .expect(200);
      expect(res.body.tags).toEqual(['cairo', 'food']);
    });
  });

  describe('BLG-02: list and view published posts', () => {
    it('lists only published, visible posts of active authors, newest first, for guests', async () => {
      await createPost(alice, { title: 'Alice draft', body: 'B' });
      const first = await createPost(alice, { title: 'First', body: 'B', status: 'PUBLISHED' });
      const second = await createPost(bob, { title: 'Second', body: 'B', status: 'PUBLISHED' });
      const hidden = await createPost(bob, { title: 'Hidden', body: 'B', status: 'PUBLISHED' });
      await posts().updateOne({ _id: new Types.ObjectId(hidden._id) }, { $set: { isHidden: true } });
      await posts().updateOne(
        { _id: new Types.ObjectId(first._id) },
        { $set: { publishedAt: new Date('2026-01-01T00:00:00Z') } },
      );
      // A-50: a deactivated author's published post is not listed.
      await posts().insertOne({
        authorId: new Types.ObjectId(gone.id),
        title: 'From a deactivated account',
        body: 'B',
        tags: [],
        images: [],
        status: 'PUBLISHED',
        publishedAt: new Date(),
        likeCount: 0,
        commentCount: 0,
        interactionScore: 0,
        isHidden: false,
      });

      const res = await t.http.get('/api/posts').expect(200);
      expect(res.body).toMatchObject({ page: 1, limit: 10, total: 2, totalPages: 1 });
      expect(res.body.items.map((p: { title: string }) => p.title)).toEqual(['Second', 'First']);
      expect(res.body.items[0]).toMatchObject({
        _id: second._id,
        title: 'Second',
        author: { id: bob.id, name: 'Bob Explorer' },
        excerpt: 'B',
        tags: [],
        coverImageUrl: null,
        likeCount: 0,
        commentCount: 0,
      });
      expect(res.body.items[0].publishedAt).toEqual(expect.any(String));
      expect(res.body.items[0].body).toBeUndefined();
    });

    it('filters by tag, case-insensitively', async () => {
      await createPost(alice, { title: 'Egypt', body: 'B', tags: ['egypt'], status: 'PUBLISHED' });
      await createPost(alice, { title: 'France', body: 'B', tags: ['france'], status: 'PUBLISHED' });
      const res = await t.http.get('/api/posts?tag=EGYPT').expect(200);
      expect(res.body.items.map((p: { title: string }) => p.title)).toEqual(['Egypt']);
    });

    it('returns an empty page, not an error, when nothing matches', async () => {
      const res = await t.http.get('/api/posts?tag=nowhere').expect(200);
      expect(res.body).toMatchObject({ items: [], total: 0 });
    });

    it('paginates and rejects unknown sort fields', async () => {
      for (let i = 0; i < 3; i++) await createPost(alice, { title: `P${i}`, body: 'B', status: 'PUBLISHED' });
      const res = await t.http.get('/api/posts?limit=2&page=2').expect(200);
      expect(res.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
      expect(res.body.items).toHaveLength(1);
      const bad = await t.http.get('/api/posts?sort=body').expect(400);
      expect(bad.body.code).toBe('INVALID_SORT');
    });

    it('cuts long bodies to a 200-character excerpt', async () => {
      await createPost(alice, { title: 'Long', body: 'word '.repeat(100), status: 'PUBLISHED' });
      const res = await t.http.get('/api/posts').expect(200);
      expect(res.body.items[0].excerpt.length).toBeLessThanOrEqual(201);
      expect(res.body.items[0].excerpt.endsWith('…')).toBe(true);
    });

    it('shows a published post page with author, comments in order and like info', async () => {
      const post = await createPost(alice, { title: 'Luxor', body: 'Full body', tags: ['egypt'], status: 'PUBLISHED' });
      const postId = new Types.ObjectId(post._id);
      await t.connection.collection('comments').insertMany([
        {
          postId,
          authorId: new Types.ObjectId(bob.id),
          body: 'Second',
          isHidden: false,
          createdAt: new Date('2026-11-02'),
          updatedAt: new Date(),
        },
        {
          postId,
          authorId: new Types.ObjectId(gone.id),
          body: 'First',
          isHidden: false,
          createdAt: new Date('2026-11-01'),
          updatedAt: new Date(),
        },
        {
          postId,
          authorId: new Types.ObjectId(bob.id),
          body: 'Hidden one',
          isHidden: true,
          createdAt: new Date('2026-11-03'),
          updatedAt: new Date(),
        },
      ]);
      await t.connection
        .collection('likes')
        .insertOne({ postId, userId: new Types.ObjectId(bob.id), createdAt: new Date() });

      const guest = await t.http.get(`/api/posts/${post._id}`).expect(200);
      expect(guest.body).toMatchObject({
        title: 'Luxor',
        body: 'Full body',
        tags: ['egypt'],
        images: [],
        status: 'PUBLISHED',
        author: { id: alice.id, name: 'Alice Traveller' },
        likedByMe: false,
      });
      expect(guest.body.comments.map((c: { body: string }) => c.body)).toEqual(['First', 'Second']);
      // A-50: comments of deactivated accounts stay, shown as "Deleted user".
      expect(guest.body.comments[0].author).toEqual({ id: null, name: 'Deleted user' });

      // GEN-10: the hidden comment is visible to its author and to admins only.
      const asBob = await t.http
        .get(`/api/posts/${post._id}`)
        .set(...asUser(bob))
        .expect(200);
      expect(asBob.body.comments.map((c: { body: string }) => c.body)).toEqual(['First', 'Second', 'Hidden one']);
      expect(asBob.body.likedByMe).toBe(true);
      const asAdmin = await t.http
        .get(`/api/posts/${post._id}`)
        .set(...asUser(admin))
        .expect(200);
      expect(asAdmin.body.comments).toHaveLength(3);
    });

    it('hides drafts from guests and other users (404) but shows them to the author', async () => {
      const draft = await createPost(alice, { title: 'Secret', body: 'B' });
      const guest = await t.http.get(`/api/posts/${draft._id}`).expect(404);
      expect(guest.body.code).toBe('POST_NOT_FOUND');
      await t.http
        .get(`/api/posts/${draft._id}`)
        .set(...asUser(bob))
        .expect(404);
      const own = await t.http
        .get(`/api/posts/${draft._id}`)
        .set(...asUser(alice))
        .expect(200);
      expect(own.body.status).toBe('DRAFT');
    });

    it('hides admin-hidden posts from the public but not from the author or admins (GEN-10)', async () => {
      const post = await createPost(alice, { title: 'Hidden', body: 'B', status: 'PUBLISHED' });
      await posts().updateOne({ _id: new Types.ObjectId(post._id) }, { $set: { isHidden: true } });
      await t.http.get(`/api/posts/${post._id}`).expect(404);
      await t.http
        .get(`/api/posts/${post._id}`)
        .set(...asUser(bob))
        .expect(404);
      await t.http
        .get(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .expect(200);
      await t.http
        .get(`/api/posts/${post._id}`)
        .set(...asUser(admin))
        .expect(200);
    });

    it('returns 400 for a malformed id and 404 for an unknown one', async () => {
      const bad = await t.http.get('/api/posts/not-an-id').expect(400);
      expect(bad.body.code).toBe('INVALID_ID');
      await t.http.get(`/api/posts/${new Types.ObjectId().toString()}`).expect(404);
    });
  });

  describe('BLG-03: my posts', () => {
    it('requires login', async () => {
      await t.http.get('/api/posts/mine').expect(401);
    });

    it("lists my drafts and published posts with status, dates and counts, not other people's posts", async () => {
      await createPost(alice, { title: 'Draft', body: 'B' });
      await createPost(alice, { title: 'Published', body: 'B', status: 'PUBLISHED' });
      await createPost(bob, { title: 'Bob post', body: 'B', status: 'PUBLISHED' });

      const res = await t.http
        .get('/api/posts/mine')
        .set(...asUser(alice))
        .expect(200);
      expect(res.body.total).toBe(2);
      expect(res.body.items.map((p: { title: string }) => p.title).sort()).toEqual(['Draft', 'Published']);
      const item = res.body.items[0];
      expect(Object.keys(item)).toEqual(
        expect.arrayContaining(['_id', 'title', 'status', 'createdAt', 'publishedAt', 'likeCount', 'commentCount']),
      );
      expect(item.body).toBeUndefined();

      const drafts = await t.http
        .get('/api/posts/mine?status=DRAFT')
        .set(...asUser(alice))
        .expect(200);
      expect(drafts.body.items.map((p: { title: string }) => p.title)).toEqual(['Draft']);
    });
  });

  describe('BLG-04: only the author edits or deletes', () => {
    it('lets the author edit title and body and publish a draft', async () => {
      const draft = await createPost(alice, { title: 'Old', body: 'Old body' });
      const res = await t.http
        .patch(`/api/posts/${draft._id}`)
        .set(...asUser(alice))
        .send({ title: 'New', body: 'New body', status: 'PUBLISHED' })
        .expect(200);
      expect(res.body).toMatchObject({ title: 'New', body: 'New body', status: 'PUBLISHED' });
      expect(res.body.publishedAt).toEqual(expect.any(String));
      await t.http.get(`/api/posts/${draft._id}`).expect(200);
    });

    it('keeps the first publication date when a post is unpublished and republished (A-802)', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B', status: 'PUBLISHED' });
      await t.http
        .patch(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .send({ status: 'DRAFT' })
        .expect(200);
      await t.http.get(`/api/posts/${post._id}`).expect(404);
      const res = await t.http
        .patch(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .send({ status: 'PUBLISHED' })
        .expect(200);
      expect(res.body.publishedAt).toBe(post.publishedAt);
    });

    it('rejects an empty title on edit (400)', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B' });
      await t.http
        .patch(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .send({ title: '' })
        .expect(400);
    });

    it('forbids other users from editing or deleting a published post (403)', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B', status: 'PUBLISHED' });
      const edit = await t.http
        .patch(`/api/posts/${post._id}`)
        .set(...asUser(bob))
        .send({ title: 'Hacked' })
        .expect(403);
      expect(edit.body.code).toBe('NOT_POST_AUTHOR');
      const del = await t.http
        .delete(`/api/posts/${post._id}`)
        .set(...asUser(bob))
        .expect(403);
      expect(del.body.code).toBe('NOT_POST_AUTHOR');
      const after = await t.http.get(`/api/posts/${post._id}`).expect(200);
      expect(after.body.title).toBe('T');
    });

    it("answers 404 when another user tries to edit someone else's draft", async () => {
      const draft = await createPost(alice, { title: 'T', body: 'B' });
      await t.http
        .patch(`/api/posts/${draft._id}`)
        .set(...asUser(bob))
        .send({ title: 'X' })
        .expect(404);
    });

    it('requires login to edit or delete (401)', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B', status: 'PUBLISHED' });
      await t.http.patch(`/api/posts/${post._id}`).send({ title: 'X' }).expect(401);
      await t.http.delete(`/api/posts/${post._id}`).expect(401);
    });

    it('deletes the post with its comments and likes (204, then 404)', async () => {
      const post = await createPost(alice, { title: 'T', body: 'B', status: 'PUBLISHED' });
      const keep = await createPost(alice, { title: 'Keep', body: 'B', status: 'PUBLISHED' });
      const postId = new Types.ObjectId(post._id);
      const keepId = new Types.ObjectId(keep._id);
      await t.connection.collection('comments').insertMany([
        {
          postId,
          authorId: new Types.ObjectId(bob.id),
          body: 'c',
          isHidden: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        {
          postId: keepId,
          authorId: new Types.ObjectId(bob.id),
          body: 'c',
          isHidden: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);
      await t.connection.collection('likes').insertMany([
        { postId, userId: new Types.ObjectId(bob.id), createdAt: new Date() },
        { postId: keepId, userId: new Types.ObjectId(bob.id), createdAt: new Date() },
      ]);

      await t.http
        .delete(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .expect(204);
      await t.http
        .get(`/api/posts/${post._id}`)
        .set(...asUser(alice))
        .expect(404);
      expect(await t.connection.collection('comments').countDocuments({ postId })).toBe(0);
      expect(await t.connection.collection('likes').countDocuments({ postId })).toBe(0);
      expect(await t.connection.collection('comments').countDocuments({ postId: keepId })).toBe(1);
      expect(await t.connection.collection('likes').countDocuments({ postId: keepId })).toBe(1);
    });
  });
});
