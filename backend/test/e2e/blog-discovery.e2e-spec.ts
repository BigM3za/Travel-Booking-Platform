// Owner: Member 8. End-to-end tests for tag pages (BLG-08), keyword search (BLG-09), post images (BLG-10)
// and the author page (BLG-12). In-memory MongoDB only, never Atlas.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { AccountStatus, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4 not really an image');

function makeUser(email: string, role = Role.USER): AuthUser {
  return { id: new Types.ObjectId().toString(), email, role };
}

describe('Blog tags, search, images and authors (BLG-08, BLG-09, BLG-10, BLG-12)', () => {
  let t: TestApp;
  const alice = makeUser('alice@travel.test');
  const bob = makeUser('bob@travel.test');
  const gone = makeUser('gone@travel.test');
  const admin = makeUser('admin@travel.test', Role.ADMIN);
  const joined = new Date('2026-09-01T08:00:00Z');

  const posts = () => t.connection.collection('posts');

  async function createPost(user: AuthUser, body: Record<string, unknown>) {
    const res = await t.http
      .post('/api/posts')
      .set(...asUser(user))
      .send({ body: 'Body', status: 'PUBLISHED', ...body })
      .expect(201);
    return res.body._id as string;
  }

  async function setScore(id: string, likeCount: number, publishedAt?: Date) {
    await posts().updateOne(
      { _id: new Types.ObjectId(id) },
      { $set: { likeCount, interactionScore: likeCount, ...(publishedAt ? { publishedAt } : {}) } },
    );
  }

  const titles = (res: { body: { items: { title: string }[] } }) => res.body.items.map((p) => p.title);

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await t.connection.collection('users').insertMany(
      (
        [
          [alice, 'Alice Nile', AccountStatus.ACTIVE],
          [bob, 'Bob Desert', AccountStatus.ACTIVE],
          [gone, 'Gone Luxor', AccountStatus.DEACTIVATED],
          [admin, 'Admin Luxor', AccountStatus.ACTIVE],
        ] as [AuthUser, string, AccountStatus][]
      ).map(([u, name, status]) => ({
        _id: new Types.ObjectId(u.id),
        name,
        email: u.email,
        passwordHash: 'x',
        role: u.role,
        status,
        createdAt: joined,
        updatedAt: joined,
      })),
    );
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(async () => {
    await posts().deleteMany({});
    await t.connection.collection('itineraries').deleteMany({});
  });

  describe('BLG-08: posts of a tag', () => {
    it('lists published posts with the tag, case-insensitively, newest first', async () => {
      const older = await createPost(alice, { title: 'Older', tags: ['Egypt'] });
      await createPost(bob, { title: 'Newer', tags: ['egypt', 'food'] });
      await createPost(bob, { title: 'Other', tags: ['france'] });
      await createPost(alice, { title: 'Draft', tags: ['egypt'], status: 'DRAFT' });
      await setScore(older, 0, new Date('2026-01-01'));

      const res = await t.http.get('/api/tags/EGYPT/posts').expect(200);
      expect(titles(res)).toEqual(['Newer', 'Older']);
      expect(res.body.items[0]).toMatchObject({ author: { name: 'Bob Desert' }, tags: ['egypt', 'food'] });
    });

    it('returns an empty page for an unused tag and 400 for a tag over 30 characters', async () => {
      const res = await t.http.get('/api/tags/nothing/posts').expect(200);
      expect(res.body).toMatchObject({ items: [], total: 0 });
      await t.http.get(`/api/tags/${'x'.repeat(31)}/posts`).expect(400);
    });
  });

  describe('BLG-09: keyword search', () => {
    it('matches the title, a tag or the author name, partially and case-insensitively', async () => {
      await createPost(alice, { title: 'Sunrise over KARNAK' });
      await createPost(bob, { title: 'Desert camping', tags: ['karnak-trip'] });
      await createPost(bob, { title: 'Unrelated' });
      expect(titles(await t.http.get('/api/posts?q=karnak').expect(200)).sort()).toEqual([
        'Desert camping',
        'Sunrise over KARNAK',
      ]);
      // "nile" is only in Alice's name.
      expect(titles(await t.http.get('/api/posts?q=NILE').expect(200))).toEqual(['Sunrise over KARNAK']);
    });

    it('orders by interaction score, then newest first, and returns title, author, date and excerpt', async () => {
      const low = await createPost(alice, { title: 'Trip low' });
      const highOld = await createPost(alice, { title: 'Trip high old' });
      const highNew = await createPost(bob, { title: 'Trip high new' });
      await setScore(low, 1);
      await setScore(highOld, 5, new Date('2026-01-01'));
      await setScore(highNew, 5, new Date('2026-06-01'));

      const res = await t.http.get('/api/posts?q=trip').expect(200);
      expect(titles(res)).toEqual(['Trip high new', 'Trip high old', 'Trip low']);
      expect(Object.keys(res.body.items[0])).toEqual(
        expect.arrayContaining(['title', 'author', 'publishedAt', 'excerpt']),
      );
    });

    it('never finds drafts, hidden posts or deactivated authors, and the name of a deactivated author is not searchable', async () => {
      await createPost(alice, { title: 'Luxor draft', status: 'DRAFT' });
      const hidden = await createPost(alice, { title: 'Luxor hidden' });
      await posts().updateOne({ _id: new Types.ObjectId(hidden) }, { $set: { isHidden: true } });
      await posts().insertOne({
        authorId: new Types.ObjectId(gone.id),
        title: 'Old post',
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
      const res = await t.http.get('/api/posts?q=luxor').expect(200);
      expect(res.body).toMatchObject({ items: [], total: 0 });
    });

    it('treats the keyword literally (no regular expressions) and combines with a tag', async () => {
      await createPost(alice, { title: 'C++ for travellers', tags: ['code'] });
      await createPost(alice, { title: 'Cairo', tags: ['egypt'] });
      expect(titles(await t.http.get('/api/posts?q=c%2B%2B').expect(200))).toEqual(['C++ for travellers']);
      expect(titles(await t.http.get('/api/posts?q=.*').expect(200))).toEqual([]);
      expect(titles(await t.http.get('/api/posts?q=c&tag=egypt').expect(200))).toEqual(['Cairo']);
    });
  });

  describe('BLG-10: post images', () => {
    it('lets the author add up to 5 images and refuses a sixth (409)', async () => {
      const id = await createPost(alice, { title: 'Photos' });
      for (let i = 0; i < 5; i++) {
        const res = await t.http
          .post(`/api/posts/${id}/images`)
          .set(...asUser(alice))
          .attach('image', PNG, { filename: `p${i}.png`, contentType: 'image/png' })
          .expect(201);
        expect(res.body.images).toHaveLength(i + 1);
      }
      const sixth = await t.http
        .post(`/api/posts/${id}/images`)
        .set(...asUser(alice))
        .attach('image', PNG, { filename: 'p6.png', contentType: 'image/png' })
        .expect(409);
      expect(sixth.body.code).toBe('IMAGE_LIMIT_REACHED');

      const list = await t.http.get('/api/posts').expect(200);
      expect(list.body.items[0].coverImageUrl).toMatch(/^\/uploads\/.+\.png$/);
    });

    it('rejects a file that is not a real JPG or PNG (400) and a missing file (400)', async () => {
      const id = await createPost(alice, { title: 'Photos' });
      const fake = await t.http
        .post(`/api/posts/${id}/images`)
        .set(...asUser(alice))
        .attach('image', PDF, { filename: 'fake.png', contentType: 'image/png' })
        .expect(400);
      expect(fake.body.code).toBe('INVALID_IMAGE_TYPE');
      const missing = await t.http
        .post(`/api/posts/${id}/images`)
        .set(...asUser(alice))
        .expect(400);
      expect(missing.body.code).toBe('IMAGE_REQUIRED');
    });

    it('only the author adds or removes images (403 for others, 401 for guests)', async () => {
      const id = await createPost(alice, { title: 'Photos' });
      await t.http
        .post(`/api/posts/${id}/images`)
        .set(...asUser(bob))
        .attach('image', PNG, { filename: 'x.png', contentType: 'image/png' })
        .expect(403);
      await t.http
        .post(`/api/posts/${id}/images`)
        .attach('image', PNG, { filename: 'x.png', contentType: 'image/png' })
        .expect(401);
    });

    it('removes an image and deletes its file; an unknown image is 404', async () => {
      const id = await createPost(alice, { title: 'Photos' });
      const added = await t.http
        .post(`/api/posts/${id}/images`)
        .set(...asUser(alice))
        .attach('image', PNG, { filename: 'x.png', contentType: 'image/png' })
        .expect(201);
      const image = added.body.images[0];
      const file = join(t.uploadDir, image.url.replace('/uploads/', ''));
      expect(existsSync(file)).toBe(true);

      await t.http
        .delete(`/api/posts/${id}/images/${image._id}`)
        .set(...asUser(bob))
        .expect(403);
      const removed = await t.http
        .delete(`/api/posts/${id}/images/${image._id}`)
        .set(...asUser(alice))
        .expect(200);
      expect(removed.body.images).toHaveLength(0);
      expect(existsSync(file)).toBe(false);

      const again = await t.http
        .delete(`/api/posts/${id}/images/${image._id}`)
        .set(...asUser(alice))
        .expect(404);
      expect(again.body.code).toBe('IMAGE_NOT_FOUND');
    });
  });

  describe('BLG-12: author page', () => {
    function itinerary(ownerId: string, title: string, extra: Record<string, unknown> = {}) {
      return {
        ownerId: new Types.ObjectId(ownerId),
        title,
        countries: ['EG'],
        startDate: new Date('2026-12-01'),
        visibility: 'PUBLIC',
        isHidden: false,
        days: [],
        transportCosts: [],
        dayCount: 3,
        cityIds: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        ...extra,
      };
    }

    it('shows name, join date, published posts and public itineraries only', async () => {
      await createPost(alice, { title: 'Published one' });
      await createPost(alice, { title: 'My draft', status: 'DRAFT' });
      await createPost(bob, { title: 'Not mine' });
      await t.connection
        .collection('itineraries')
        .insertMany([
          itinerary(alice.id, 'Public trip'),
          itinerary(alice.id, 'Private trip', { visibility: 'PRIVATE' }),
          itinerary(alice.id, 'Hidden trip', { isHidden: true }),
          itinerary(bob.id, 'Bob trip'),
        ]);

      const res = await t.http.get(`/api/authors/${alice.id}`).expect(200);
      expect(res.body).toMatchObject({ id: alice.id, name: 'Alice Nile', joinedAt: joined.toISOString() });
      expect(titles({ body: res.body.posts })).toEqual(['Published one']);
      expect(res.body.posts).toMatchObject({ page: 1, total: 1 });
      expect(res.body.itineraries).toHaveLength(1);
      expect(res.body.itineraries[0]).toMatchObject({ title: 'Public trip', countries: ['EG'], dayCount: 3 });
    });

    it('returns 404 for a deactivated account, an admin, an unknown id and a malformed id', async () => {
      for (const id of [gone.id, admin.id, new Types.ObjectId().toString(), 'nope']) {
        const res = await t.http.get(`/api/authors/${id}`).expect(404);
        expect(res.body.code).toBe('AUTHOR_NOT_FOUND');
      }
    });
  });
});
