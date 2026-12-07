// Owner: Member 3. FLT-01 (GET /api/airlines, audit on create), FLT-30 (GET /api/airlines/:id/flights).
import { Types } from 'mongoose';
import { CabinClass, FlightStatus, ProviderType, Role } from '../../src/common/enums';
import { localDateOf, utcToLocal } from '../../src/common/time';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Airline lists and audit (FLT-01, FLT-30)', () => {
  let t: TestApp;
  let admin: ReturnType<typeof asUser>;
  let normalUser: ReturnType<typeof asUser>;
  let arrCode: string;
  const tz: Record<string, string> = {};

  const moderatorFor = (airlineId: string) =>
    asUser({
      id: new Types.ObjectId().toString(),
      email: `mod${airlineId}@test.com`,
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: airlineId },
    });

  async function makeAirline(name: string, code: string, isActive = true) {
    const airline = await t.connection.model('Airline').create({ name, code, isActive });
    const id = String(airline._id);
    return { id, moderator: moderatorFor(id) };
  }

  async function makeFlight(airlineId: string, number: string, depIso: string, status = FlightStatus.SCHEDULED) {
    const dep = new Date(depIso);
    await t.connection.model('Flight').create({
      airlineId: new Types.ObjectId(airlineId),
      flightNumber: number,
      departureAirport: 'CAI',
      arrivalAirport: arrCode,
      departureAt: dep,
      arrivalAt: new Date(dep.getTime() + 4 * 60 * 60 * 1000),
      departureLocalDate: localDateOf(dep, tz['CAI']),
      status,
      cabins: [
        {
          cabinClass: CabinClass.ECONOMY,
          seatsTotal: 10,
          seatsAvailable: 7,
          seatsHeld: 2,
          seatsBooked: 1,
          price: 200,
          freeBags: 1,
          maxBagKg: 23,
        },
      ],
    });
  }

  const numbers = (body: { items: { flightNumber: string }[] }) => body.items.map((i) => i.flightNumber);
  const names = (body: { items: { name: string }[] }) => body.items.map((i) => i.name);

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
    await t.connection.model('Airline').syncIndexes();
    await t.connection.model('Flight').syncIndexes();

    const airports = await t.connection.collection('airports').find().toArray();
    for (const a of airports) tz[String(a._id)] = a.timezone as string;
    arrCode = String(airports.find((a) => String(a._id) !== 'CAI')!._id);

    admin = asUser({ id: new Types.ObjectId().toString(), email: 'admin@test.com', role: Role.ADMIN });
    normalUser = asUser({ id: new Types.ObjectId().toString(), email: 'u@test.com', role: Role.USER });
  });

  afterAll(async () => {
    await t.close();
  });

  describe('GET /api/airlines (FLT-01)', () => {
    beforeAll(async () => {
      await makeAirline('Nile Wings', 'NW');
      await makeAirline('Nile Cargo', 'NC', false);
      await makeAirline('Delta Sky', 'DS');
    });

    it('is public and lists active airlines only, in the paginated envelope, without policies', async () => {
      const res = await t.http.get('/api/airlines?search=nile').expect(200);
      expect(res.body).toMatchObject({ page: 1, limit: 10, total: 1, totalPages: 1 });
      expect(names(res.body)).toEqual(['Nile Wings']);
      expect(res.body.items[0]).toMatchObject({ name: 'Nile Wings', code: 'NW', isActive: true, logo: null });
      expect(res.body.items[0]).not.toHaveProperty('baggagePolicy');
      expect(res.body.items[0]).not.toHaveProperty('cancellationPolicy');
      await t.http.get('/api/airlines?search=nile').set(...normalUser).expect(200);
    });

    it('ACC-15: admins also see deactivated airlines and can filter them with isActive', async () => {
      const all = await t.http.get('/api/airlines?search=nile').set(...admin).expect(200);
      expect(names(all.body)).toEqual(['Nile Cargo', 'Nile Wings']);
      const inactive = await t.http.get('/api/airlines?search=nile&isActive=false').set(...admin).expect(200);
      expect(names(inactive.body)).toEqual(['Nile Cargo']);
      const active = await t.http.get('/api/airlines?search=nile&isActive=true').set(...admin).expect(200);
      expect(names(active.body)).toEqual(['Nile Wings']);
    });

    it('everyone else cannot use isActive to see deactivated airlines', async () => {
      const guest = await t.http.get('/api/airlines?search=nile&isActive=false').expect(200);
      expect(names(guest.body)).toEqual(['Nile Wings']);
      const user = await t.http.get('/api/airlines?search=nile&isActive=false').set(...normalUser).expect(200);
      expect(names(user.body)).toEqual(['Nile Wings']);
    });

    it('searches by name without case and treats special characters as plain text', async () => {
      const res = await t.http.get('/api/airlines?search=DELTA').expect(200);
      expect(names(res.body)).toEqual(['Delta Sky']);
      const special = await t.http.get('/api/airlines?search=' + encodeURIComponent('(((')).expect(200);
      expect(special.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
    });

    it('GEN-05: sorts and paginates', async () => {
      await makeAirline('Sort Air 1', 'S1');
      await makeAirline('Sort Air 2', 'S2');
      await makeAirline('Sort Air 3', 'S3');
      const asc = await t.http.get('/api/airlines?search=sort air').expect(200);
      expect(names(asc.body)).toEqual(['Sort Air 1', 'Sort Air 2', 'Sort Air 3']);
      const page2 = await t.http.get('/api/airlines?search=sort air&sort=-name&limit=2&page=2').expect(200);
      expect(names(page2.body)).toEqual(['Sort Air 1']);
      expect(page2.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
      const byCode = await t.http.get('/api/airlines?search=sort air&sort=-code').expect(200);
      expect(names(byCode.body)).toEqual(['Sort Air 3', 'Sort Air 2', 'Sort Air 1']);
    });

    it('GEN-02: rejects a sort field that is not allowed, a bad limit, a bad isActive and unknown parameters', async () => {
      const sort = await t.http.get('/api/airlines?sort=passwordHash').expect(400);
      expect(sort.body.code).toBe('INVALID_SORT');
      expect((await t.http.get('/api/airlines?limit=51').expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await t.http.get('/api/airlines?isActive=maybe').set(...admin).expect(400)).body.code).toBe('VALIDATION_FAILED');
      await t.http.get('/api/airlines?foo=1').expect(400);
    });

    it('GEN-04: nothing found is 200 with an empty list', async () => {
      const res = await t.http.get('/api/airlines?search=zzzzzz').expect(200);
      expect(res.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
    });

    it('is not shadowed by GET /api/airlines/:id', async () => {
      const res = await t.http.get('/api/airlines').expect(200);
      expect(res.body.code).not.toBe('INVALID_ID');
      expect(Array.isArray(res.body.items)).toBe(true);
    });
  });

  describe('GET /api/airlines/:id/flights (FLT-30)', () => {
    let airline: { id: string; moderator: ReturnType<typeof asUser> };
    let other: { id: string; moderator: ReturnType<typeof asUser> };

    beforeAll(async () => {
      airline = await makeAirline('Flights Air', 'FA');
      other = await makeAirline('Other Flights Air', 'OF');
      await makeFlight(airline.id, 'LF1', '2030-06-10T05:00:00Z');
      await makeFlight(airline.id, 'LF2', '2030-06-11T05:00:00Z', FlightStatus.CANCELLED);
      await makeFlight(airline.id, 'LF3', '2030-06-12T05:00:00Z', FlightStatus.DEPARTED);
      await makeFlight(other.id, 'GX1', '2030-06-10T06:00:00Z');
    });

    const list = (qs = '', as = airline.moderator) =>
      t.http.get(`/api/airlines/${airline.id}/flights${qs}`).set(...as);

    it('shows every status of the moderator\'s own airline only, newest departure first', async () => {
      const res = await list().expect(200);
      expect(numbers(res.body)).toEqual(['LF3', 'LF2', 'LF1']);
      expect(res.body).toMatchObject({ page: 1, limit: 10, total: 3, totalPages: 1 });
      expect(res.body.items.map((i: { status: string }) => i.status)).toEqual(['DEPARTED', 'CANCELLED', 'SCHEDULED']);
    });

    it('GEN-06: each flight has UTC and local times with the zone, and the seat counters of its cabins', async () => {
      const res = await list('?search=lf1').expect(200);
      const dep = new Date('2030-06-10T05:00:00Z');
      const arr = new Date(dep.getTime() + 4 * 60 * 60 * 1000);
      expect(res.body.items[0]).toMatchObject({
        flightNumber: 'LF1',
        departureAirport: 'CAI',
        arrivalAirport: arrCode,
        departureAt: dep.toISOString(),
        departureLocal: utcToLocal(dep, tz['CAI']),
        departureTimezone: tz['CAI'],
        arrivalLocal: utcToLocal(arr, tz[arrCode]),
        arrivalTimezone: tz[arrCode],
      });
      expect(res.body.items[0].cabins[0]).toMatchObject({
        cabinClass: 'ECONOMY',
        seatsTotal: 10,
        seatsAvailable: 7,
        seatsHeld: 2,
        seatsBooked: 1,
        price: 200,
      });
    });

    it('filters by status and by flight number, sorts and paginates', async () => {
      expect(numbers((await list('?status=CANCELLED').expect(200)).body)).toEqual(['LF2']);
      expect(numbers((await list('?search=LF3').expect(200)).body)).toEqual(['LF3']);
      expect(numbers((await list('?sort=flightNumber').expect(200)).body)).toEqual(['LF1', 'LF2', 'LF3']);
      const page2 = await list('?limit=2&page=2').expect(200);
      expect(numbers(page2.body)).toEqual(['LF1']);
      expect(page2.body).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    });

    it('GEN-04: no match is 200 with an empty list', async () => {
      const res = await list('?search=NOPE').expect(200);
      expect(res.body).toMatchObject({ items: [], total: 0, totalPages: 0 });
    });

    it('GEN-02: rejects a bad status and a sort field that is not allowed', async () => {
      expect((await list('?status=FLYING').expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await list('?sort=cabins').expect(400)).body.code).toBe('INVALID_SORT');
    });

    it('only the moderator of that airline can read it (403 / 401), 404 for an airline that does not exist', async () => {
      const wrong = await list('', other.moderator).expect(403);
      expect(wrong.body.code).toBe('PROVIDER_NOT_ASSIGNED');
      expect((await list('', normalUser).expect(403)).body.code).toBe('ROLE_NOT_ALLOWED');
      await list('', admin).expect(403);
      await t.http.get(`/api/airlines/${airline.id}/flights`).expect(401);
      const ghostId = new Types.ObjectId().toString();
      const ghost = await t.http.get(`/api/airlines/${ghostId}/flights`).set(...moderatorFor(ghostId)).expect(404);
      expect(ghost.body.code).toBe('AIRLINE_NOT_FOUND');
    });
  });

  describe('Audit entry on airline creation (FLT-01, GEN-07)', () => {
    it('writes one AIRLINE_CREATED entry with the admin as actor', async () => {
      const res = await t.http.post('/api/airlines').set(...admin).send({ name: 'Audited Air', code: 'AU' }).expect(201);
      const entries = await t.connection.collection('audit_logs').find({ action: 'AIRLINE_CREATED', targetId: res.body._id }).toArray();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actorRole: 'ADMIN',
        targetType: 'AIRLINE',
        details: { name: 'Audited Air', code: 'AU' },
      });
      expect(entries[0].actorId).toBeDefined();
    });

    it('a duplicate code (409) leaves no second airline and no second audit entry', async () => {
      const dup = await t.http.post('/api/airlines').set(...admin).send({ name: 'Audited Air Again', code: 'AU' }).expect(409);
      expect(dup.body.code).toBe('DUPLICATE');
      expect(await t.connection.collection('airlines').countDocuments({ code: 'AU' })).toBe(1);
      expect(await t.connection.collection('audit_logs').countDocuments({ action: 'AIRLINE_CREATED', 'details.code': 'AU' })).toBe(1);
    });

    it('a rejected request (400, 403) writes no audit entry', async () => {
      const before = await t.connection.collection('audit_logs').countDocuments({ action: 'AIRLINE_CREATED' });
      await t.http.post('/api/airlines').set(...admin).send({ name: 'Bad Code Air', code: 'TOOLONG' }).expect(400);
      await t.http.post('/api/airlines').set(...normalUser).send({ name: 'Sneaky Air', code: 'SN' }).expect(403);
      expect(await t.connection.collection('audit_logs').countDocuments({ action: 'AIRLINE_CREATED' })).toBe(before);
    });
  });
});