/// <reference types="multer" />
// Owner: Member 3. FLT-01, GEN-08: POST /api/airlines/:id/logo.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Types } from 'mongoose';
import { ProviderType, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

// A real 1x1 PNG, and bytes that start like a JPEG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PDF = Buffer.from('%PDF-1.4 not really an image');

describe('Airline logo (FLT-01, GEN-08)', () => {
  let t: TestApp;
  let counter = 0;
  let normalUser: ReturnType<typeof asUser>;

  const moderatorFor = (airlineId: string) =>
    asUser({
      id: new Types.ObjectId().toString(),
      email: `mod${airlineId}@test.com`,
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: airlineId },
    });

  async function makeAirline() {
    counter += 1;
    const airline = await t.connection.model('Airline').create({ name: `Logo Air ${counter}`, code: `L${counter}` });
    const id = String(airline._id);
    return { id, moderator: moderatorFor(id) };
  }

  const upload = (id: string, as: ReturnType<typeof asUser>, file: Buffer, filename: string, contentType: string) =>
    t.http.post(`/api/airlines/${id}/logo`).set(...as).attach('image', file, { filename, contentType });

  const fileOf = (url: string) => join(t.uploadDir, url.replace('/uploads/', ''));

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    normalUser = asUser({ id: new Types.ObjectId().toString(), email: 'u@test.com', role: Role.USER });
  });

  afterAll(async () => {
    await t.close();
  });

  it('FLT-01: the assigned moderator uploads a logo, it is stored, served and shown on the airline', async () => {
    const { id, moderator } = await makeAirline();
    const res = await upload(id, moderator, PNG, 'logo.png', 'image/png').expect(201);
    expect(res.body.logo).toMatchObject({
      url: expect.stringMatching(/^\/uploads\/[0-9a-f-]{36}\.png$/),
      mimeType: 'image/png',
      sizeBytes: PNG.length,
      originalName: 'logo.png',
    });
    expect(existsSync(fileOf(res.body.logo.url))).toBe(true);
    await t.http.get(res.body.logo.url).expect(200);
    const airline = await t.http.get(`/api/airlines/${id}`).expect(200);
    expect(airline.body.logo.url).toBe(res.body.logo.url);
  });

  it('GEN-08: a second upload replaces the logo (still only one) and deletes the old file', async () => {
    const { id, moderator } = await makeAirline();
    const first = (await upload(id, moderator, PNG, 'one.png', 'image/png').expect(201)).body.logo;
    const second = (await upload(id, moderator, JPEG, 'two.jpg', 'image/jpeg').expect(201)).body.logo;
    expect(second.url).not.toBe(first.url);
    expect(second.url).toMatch(/\.jpg$/);
    expect(existsSync(fileOf(first.url))).toBe(false);
    expect(existsSync(fileOf(second.url))).toBe(true);
    const stored = await t.connection.collection('airlines').findOne({ _id: new Types.ObjectId(id) });
    expect(stored!.logo.url).toBe(second.url);
  });

  it('GEN-08: rejects a fake image, another type, a missing file, and keeps the previous logo', async () => {
    const { id, moderator } = await makeAirline();
    const good = (await upload(id, moderator, PNG, 'ok.png', 'image/png').expect(201)).body.logo;
    const fake = await upload(id, moderator, PDF, 'fake.png', 'image/png').expect(400);
    expect(fake.body.code).toBe('INVALID_IMAGE_TYPE');
    const gif = await upload(id, moderator, PNG, 'anim.gif', 'image/gif').expect(400);
    expect(gif.body.code).toBe('INVALID_IMAGE_TYPE');
    const none = await t.http.post(`/api/airlines/${id}/logo`).set(...moderator).field('note', 'no file').expect(400);
    expect(none.body.code).toBe('IMAGE_REQUIRED');
    const airline = await t.http.get(`/api/airlines/${id}`).expect(200);
    expect(airline.body.logo.url).toBe(good.url);
    expect(existsSync(fileOf(good.url))).toBe(true);
  });

  it('GEN-08: rejects images over 5 MB with 413', async () => {
    const { id, moderator } = await makeAirline();
    const big = Buffer.concat([PNG.subarray(0, 8), Buffer.alloc(5 * 1024 * 1024)]);
    const res = await upload(id, moderator, big, 'huge.png', 'image/png').expect(413);
    expect(res.body.code).toBe('IMAGE_TOO_LARGE');
  });

  it('only the assigned moderator can upload: 403 for another airline, a user and an admin, 401 without login', async () => {
    const { id } = await makeAirline();
    const other = await makeAirline();
    const wrong = await upload(id, other.moderator, PNG, 'x.png', 'image/png').expect(403);
    expect(wrong.body.code).toBe('PROVIDER_NOT_ASSIGNED');
    await upload(id, normalUser, PNG, 'x.png', 'image/png').expect(403);
    const admin = asUser({ id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN });
    await upload(id, admin, PNG, 'x.png', 'image/png').expect(403);
    await t.http.post(`/api/airlines/${id}/logo`).attach('image', PNG, { filename: 'x.png', contentType: 'image/png' }).expect(401);
    const airline = await t.http.get(`/api/airlines/${id}`).expect(200);
    expect(airline.body.logo).toBeNull();
  });

  it('answers 404 when the moderator is assigned to an airline that does not exist', async () => {
    const ghostId = new Types.ObjectId().toString();
    const res = await upload(ghostId, moderatorFor(ghostId), PNG, 'x.png', 'image/png').expect(404);
    expect(res.body.code).toBe('AIRLINE_NOT_FOUND');
  });
});