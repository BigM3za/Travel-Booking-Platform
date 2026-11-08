// Owner: Member 3. FLT-01, FLT-08, FLT-09: airline profile and policy endpoints.
import { Types } from 'mongoose';
import { ProviderType, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Airlines (FLT-01, FLT-08, FLT-09)', () => {
  let t: TestApp;
  let admin: ReturnType<typeof asUser>;
  let normalUser: ReturnType<typeof asUser>;
  let counter = 0;

  const moderatorFor = (airlineId: string) =>
    asUser({
      id: new Types.ObjectId().toString(),
      email: `mod${airlineId}@test.com`,
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: airlineId },
    });

  /** Creates an airline directly in the database and returns its id and a moderator assigned to it. */
  async function makeAirline() {
    counter += 1;
    const airline = await t.connection.model('Airline').create({ name: `Test Air ${counter}`, code: `T${counter}` });
    const id = String(airline._id);
    return { id, moderator: moderatorFor(id) };
  }

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await t.connection.model('Airline').syncIndexes();
    admin = asUser({ id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN });
    normalUser = asUser({ id: new Types.ObjectId().toString(), email: 'u@test.com', role: Role.USER });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('POST /api/airlines (FLT-01)', () => {
    it('lets an admin create an airline (201), active and without a logo, with the code in uppercase', async () => {
      const res = await t.http.post('/api/airlines').set(...admin).send({ name: '  EgyptAir ', code: 'ms' }).expect(201);
      expect(res.body).toMatchObject({ name: 'EgyptAir', code: 'MS', isActive: true, logo: null });
      expect(typeof res.body._id).toBe('string');
    });

    it('rejects a duplicate code (409 DUPLICATE)', async () => {
      await t.http.post('/api/airlines').set(...admin).send({ name: 'Nile Air', code: 'NL' }).expect(201);
      const res = await t.http.post('/api/airlines').set(...admin).send({ name: 'Other Nile Air', code: 'NL' }).expect(409);
      expect(res.body.code).toBe('DUPLICATE');
    });

    it('rejects a bad code format, an empty name, a missing field and unknown fields (400)', async () => {
      const badCode = await t.http.post('/api/airlines').set(...admin).send({ name: 'X Air', code: 'ABCD' }).expect(400);
      expect(badCode.body.code).toBe('VALIDATION_FAILED');
      expect(badCode.body.details.map((d: { field: string }) => d.field)).toContain('code');
      await t.http.post('/api/airlines').set(...admin).send({ name: 'X Air', code: 'A!' }).expect(400);
      await t.http.post('/api/airlines').set(...admin).send({ name: '   ', code: 'XA' }).expect(400);
      await t.http.post('/api/airlines').set(...admin).send({ code: 'XB' }).expect(400);
      await t.http.post('/api/airlines').set(...admin).send({ name: 'X Air', code: 'XC', isActive: false }).expect(400);
    });

    it('only an admin can create airlines: 403 for a user and a moderator, 401 without login', async () => {
      const body = { name: 'Sneaky Air', code: 'SN' };
      const user = await t.http.post('/api/airlines').set(...normalUser).send(body).expect(403);
      expect(user.body.code).toBe('ROLE_NOT_ALLOWED');
      await t.http.post('/api/airlines').set(...moderatorFor(new Types.ObjectId().toString())).send(body).expect(403);
      await t.http.post('/api/airlines').send(body).expect(401);
    });
  });

  describe('GET /api/airlines/:id (FLT-01)', () => {
    it('works without login', async () => {
      const { id } = await makeAirline();
      const res = await t.http.get(`/api/airlines/${id}`).expect(200);
      expect(res.body).toMatchObject({ _id: id, isActive: true });
    });

    it('answers 404 for an unknown id and 400 for a malformed id', async () => {
      const missing = await t.http.get(`/api/airlines/${new Types.ObjectId()}`).expect(404);
      expect(missing.body.code).toBe('AIRLINE_NOT_FOUND');
      const malformed = await t.http.get('/api/airlines/not-an-id').expect(400);
      expect(malformed.body.code).toBe('INVALID_ID');
    });
  });

  describe('PATCH /api/airlines/:id (FLT-01)', () => {
    it('lets the assigned moderator edit name and code', async () => {
      const { id, moderator } = await makeAirline();
      const res = await t.http.patch(`/api/airlines/${id}`).set(...moderator).send({ name: 'Renamed Air', code: 'rn' }).expect(200);
      expect(res.body).toMatchObject({ _id: id, name: 'Renamed Air', code: 'RN' });
      const onlyName = await t.http.patch(`/api/airlines/${id}`).set(...moderator).send({ name: 'Renamed Again' }).expect(200);
      expect(onlyName.body).toMatchObject({ name: 'Renamed Again', code: 'RN' });
    });

    it('refuses the moderator of another airline (403), an admin (403), a user (403) and no login (401)', async () => {
      const { id } = await makeAirline();
      const other = await makeAirline();
      const wrongAirline = await t.http.patch(`/api/airlines/${id}`).set(...other.moderator).send({ name: 'Hijacked' }).expect(403);
      expect(wrongAirline.body.code).toBe('PROVIDER_NOT_ASSIGNED');
      expect((await t.http.patch(`/api/airlines/${id}`).set(...admin).send({ name: 'Hijacked' }).expect(403)).body.code).toBe('ROLE_NOT_ALLOWED');
      await t.http.patch(`/api/airlines/${id}`).set(...normalUser).send({ name: 'Hijacked' }).expect(403);
      await t.http.patch(`/api/airlines/${id}`).send({ name: 'Hijacked' }).expect(401);
      const unchanged = await t.http.get(`/api/airlines/${id}`).expect(200);
      expect(unchanged.body.name).not.toBe('Hijacked');
    });

    it('rejects an empty body (400), a bad code (400), unknown fields (400) and a code that is taken (409)', async () => {
      const { id, moderator } = await makeAirline();
      const taken = await makeAirline();
      const empty = await t.http.patch(`/api/airlines/${id}`).set(...moderator).send({}).expect(400);
      expect(empty.body.code).toBe('NOTHING_TO_UPDATE');
      await t.http.patch(`/api/airlines/${id}`).set(...moderator).send({ code: 'TOOLONG' }).expect(400);
      await t.http.patch(`/api/airlines/${id}`).set(...moderator).send({ isActive: false }).expect(400);
      const takenCode = (await t.connection.model('Airline').findById(taken.id).lean())!.code;
      const dup = await t.http.patch(`/api/airlines/${id}`).set(...moderator).send({ code: takenCode }).expect(409);
      expect(dup.body.code).toBe('DUPLICATE');
    });

    it('answers 404 when the moderator is assigned to an airline that does not exist', async () => {
      const ghostId = new Types.ObjectId().toString();
      const res = await t.http.patch(`/api/airlines/${ghostId}`).set(...moderatorFor(ghostId)).send({ name: 'Ghost' }).expect(404);
      expect(res.body.code).toBe('AIRLINE_NOT_FOUND');
    });
  });

  describe('PUT /api/airlines/:id/baggage-policy (FLT-08)', () => {
    it('stores the price per extra bag and the maximum extra bags, and allows a maximum of 0', async () => {
      const { id, moderator } = await makeAirline();
      const res = await t.http.put(`/api/airlines/${id}/baggage-policy`).set(...moderator).send({ extraBagPrice: 25, maxExtraBags: 2 }).expect(200);
      expect(res.body.baggagePolicy).toEqual({ extraBagPrice: 25, maxExtraBags: 2 });
      const zero = await t.http.put(`/api/airlines/${id}/baggage-policy`).set(...moderator).send({ extraBagPrice: 10.5, maxExtraBags: 0 }).expect(200);
      expect(zero.body.baggagePolicy).toEqual({ extraBagPrice: 10.5, maxExtraBags: 0 });
    });

    it('requires extraBagPrice > 0 and maxExtraBags to be an integer >= 0 (400)', async () => {
      const { id, moderator } = await makeAirline();
      const put = (body: object) => t.http.put(`/api/airlines/${id}/baggage-policy`).set(...moderator).send(body);
      const zeroPrice = await put({ extraBagPrice: 0, maxExtraBags: 1 }).expect(400);
      expect(zeroPrice.body.code).toBe('VALIDATION_FAILED');
      expect(zeroPrice.body.details.map((d: { field: string }) => d.field)).toContain('extraBagPrice');
      await put({ extraBagPrice: -5, maxExtraBags: 1 }).expect(400);
      const negativeMax = await put({ extraBagPrice: 20, maxExtraBags: -1 }).expect(400);
      expect(negativeMax.body.details.map((d: { field: string }) => d.field)).toContain('maxExtraBags');
      await put({ extraBagPrice: 20, maxExtraBags: 1.5 }).expect(400);
      await put({ extraBagPrice: 20 }).expect(400);
      await put({ extraBagPrice: 20, maxExtraBags: 1, extra: true }).expect(400);
      const unchanged = await t.http.get(`/api/airlines/${id}`).expect(200);
      expect(unchanged.body.baggagePolicy).toBeUndefined();
    });

    it('only the assigned moderator can set it (403 / 401), 404 for a ghost airline', async () => {
      const { id } = await makeAirline();
      const other = await makeAirline();
      const body = { extraBagPrice: 20, maxExtraBags: 1 };
      expect((await t.http.put(`/api/airlines/${id}/baggage-policy`).set(...other.moderator).send(body).expect(403)).body.code).toBe('PROVIDER_NOT_ASSIGNED');
      await t.http.put(`/api/airlines/${id}/baggage-policy`).set(...admin).send(body).expect(403);
      await t.http.put(`/api/airlines/${id}/baggage-policy`).send(body).expect(401);
      const ghostId = new Types.ObjectId().toString();
      await t.http.put(`/api/airlines/${ghostId}/baggage-policy`).set(...moderatorFor(ghostId)).send(body).expect(404);
    });
  });

  describe('PUT /api/airlines/:id/cancellation-policy (FLT-09)', () => {
    it('stores the tiers with the highest threshold first, whatever order they were sent in', async () => {
      const { id, moderator } = await makeAirline();
      const res = await t.http
        .put(`/api/airlines/${id}/cancellation-policy`)
        .set(...moderator)
        .send({
          tiers: [
            { daysBefore: 0, refundPercent: 0 },
            { daysBefore: 14, refundPercent: 100 },
            { daysBefore: 7, refundPercent: 50 },
          ],
        })
        .expect(200);
      expect(res.body.cancellationPolicy.tiers).toEqual([
        { daysBefore: 14, refundPercent: 100 },
        { daysBefore: 7, refundPercent: 50 },
        { daysBefore: 0, refundPercent: 0 },
      ]);
    });

    it('replaces the previous tiers, and an empty list is accepted (a 0% refund)', async () => {
      const { id, moderator } = await makeAirline();
      await t.http.put(`/api/airlines/${id}/cancellation-policy`).set(...moderator).send({ tiers: [{ daysBefore: 3, refundPercent: 20 }] }).expect(200);
      const replaced = await t.http.put(`/api/airlines/${id}/cancellation-policy`).set(...moderator).send({ tiers: [{ daysBefore: 10, refundPercent: 80 }] }).expect(200);
      expect(replaced.body.cancellationPolicy.tiers).toEqual([{ daysBefore: 10, refundPercent: 80 }]);
      const empty = await t.http.put(`/api/airlines/${id}/cancellation-policy`).set(...moderator).send({ tiers: [] }).expect(200);
      expect(empty.body.cancellationPolicy.tiers).toEqual([]);
    });

    it('rejects a duplicate daysBefore threshold (400 DUPLICATE_TIER_THRESHOLD) and stores nothing', async () => {
      const { id, moderator } = await makeAirline();
      const res = await t.http
        .put(`/api/airlines/${id}/cancellation-policy`)
        .set(...moderator)
        .send({ tiers: [{ daysBefore: 7, refundPercent: 50 }, { daysBefore: 7, refundPercent: 60 }] })
        .expect(400);
      expect(res.body.code).toBe('DUPLICATE_TIER_THRESHOLD');
      const airline = await t.http.get(`/api/airlines/${id}`).expect(200);
      expect(airline.body.cancellationPolicy.tiers).toEqual([]);
    });

    it('rejects refundPercent outside 0-100, a negative or fractional daysBefore, and a missing or malformed tiers list', async () => {
      const { id, moderator } = await makeAirline();
      const put = (body: object) => t.http.put(`/api/airlines/${id}/cancellation-policy`).set(...moderator).send(body);
      const over = await put({ tiers: [{ daysBefore: 7, refundPercent: 101 }] }).expect(400);
      expect(over.body.code).toBe('VALIDATION_FAILED');
      expect(over.body.details.map((d: { field: string }) => d.field)).toContain('tiers.0.refundPercent');
      await put({ tiers: [{ daysBefore: 7, refundPercent: -1 }] }).expect(400);
      await put({ tiers: [{ daysBefore: -1, refundPercent: 50 }] }).expect(400);
      await put({ tiers: [{ daysBefore: 1.5, refundPercent: 50 }] }).expect(400);
      await put({}).expect(400);
      await put({ tiers: 'none' }).expect(400);
      await put({ tiers: [{ daysBefore: 7, refundPercent: 50, extra: 1 }] }).expect(400);
    });

    it('accepts the limits 0 and 100 for refundPercent and 0 for daysBefore', async () => {
      const { id, moderator } = await makeAirline();
      const res = await t.http
        .put(`/api/airlines/${id}/cancellation-policy`)
        .set(...moderator)
        .send({ tiers: [{ daysBefore: 0, refundPercent: 0 }, { daysBefore: 30, refundPercent: 100 }] })
        .expect(200);
      expect(res.body.cancellationPolicy.tiers).toHaveLength(2);
    });

    it('only the assigned moderator can set it (403 / 401), 404 for a ghost airline', async () => {
      const { id } = await makeAirline();
      const other = await makeAirline();
      const body = { tiers: [{ daysBefore: 7, refundPercent: 50 }] };
      expect((await t.http.put(`/api/airlines/${id}/cancellation-policy`).set(...other.moderator).send(body).expect(403)).body.code).toBe('PROVIDER_NOT_ASSIGNED');
      await t.http.put(`/api/airlines/${id}/cancellation-policy`).set(...admin).send(body).expect(403);
      await t.http.put(`/api/airlines/${id}/cancellation-policy`).send(body).expect(401);
      const ghostId = new Types.ObjectId().toString();
      await t.http.put(`/api/airlines/${ghostId}/cancellation-policy`).set(...moderatorFor(ghostId)).send(body).expect(404);
    });
  });
});
