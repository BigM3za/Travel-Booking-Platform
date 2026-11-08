// Owner: Member 3. FLT-03: POST /api/flights.
import { Types } from 'mongoose';
import { ProviderType, Role } from '../../src/common/enums';
import { localToUtc } from '../../src/common/time';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Create flight (FLT-03)', () => {
  let t: TestApp;
  let moderator: ReturnType<typeof asUser>;
  let normalUser: ReturnType<typeof asUser>;
  let airlineId: string;
  let depTz: string;
  let arrTz: string;
  let arrCode: string;

  const body = (overrides: Record<string, unknown> = {}) => ({
    flightNumber: 'MS777',
    departureAirport: 'CAI',
    arrivalAirport: arrCode,
    departureLocal: '2030-06-10T08:00',
    arrivalLocal: '2030-06-11T12:00', // next day so it is after departure in UTC in every zone
    ...overrides,
  });

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
    await t.connection.model('Flight').syncIndexes();

    const airline = await t.connection.model('Airline').create({ name: 'Test Air', code: 'TA' });
    airlineId = String(airline._id);

    const airports = await t.connection.collection('airports').find().toArray();
    const cai = airports.find((a) => a._id === ('CAI' as unknown));
    const other = airports.find((a) => a._id !== ('CAI' as unknown))!;
    depTz = cai!.timezone as string;
    arrTz = other.timezone as string;
    arrCode = String(other._id);

    moderator = asUser({
      id: new Types.ObjectId().toString(),
      email: 'mod@test.com',
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: airlineId },
    });
    normalUser = asUser({ id: new Types.ObjectId().toString(), email: 'u@test.com', role: Role.USER });
  });

  afterAll(async () => {
    await t.close();
  });

  it('FLT-03: creates a Scheduled flight for the moderator\'s own airline and stores local times in UTC', async () => {
    const res = await t.http.post('/api/flights').set(...moderator).send(body()).expect(201);
    expect(res.body).toMatchObject({
      airlineId,
      flightNumber: 'MS777',
      departureAirport: 'CAI',
      arrivalAirport: arrCode,
      status: 'SCHEDULED',
      departureLocal: '2030-06-10T08:00',
      arrivalLocal: '2030-06-11T12:00',
      departureTimezone: depTz,
      arrivalTimezone: arrTz,
    });
    expect(res.body.departureAt).toBe(localToUtc('2030-06-10T08:00', depTz).toISOString());
    expect(res.body.arrivalAt).toBe(localToUtc('2030-06-11T12:00', arrTz).toISOString());

    const stored = await t.connection.collection('flights').findOne({ flightNumber: 'MS777' });
    expect(stored!.departureLocalDate).toBe('2030-06-10');
  });

  it('FLT-03: rejects a duplicate flight number for the same airline on the same local date (409 DUPLICATE)', async () => {
    const res = await t.http.post('/api/flights').set(...moderator).send(body()).expect(409);
    expect(res.body.code).toBe('DUPLICATE');
    await t.http.post('/api/flights').set(...moderator).send(body({ departureLocal: '2030-06-12T08:00', arrivalLocal: '2030-06-13T12:00' })).expect(201);
  });

  it('FLT-03: rejects identical airports', async () => {
    const res = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'MS801', arrivalAirport: 'CAI' })).expect(400);
    expect(res.body.code).toBe('SAME_AIRPORTS');
  });

  it('FLT-02: rejects an airport that is not in the official list', async () => {
    const res = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'MS802', arrivalAirport: 'ZZZ' })).expect(400);
    expect(res.body.code).toBe('UNKNOWN_AIRPORT');
  });

  it('FLT-03: rejects a departure in the past', async () => {
    const res = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'MS803', departureLocal: '2020-01-01T08:00', arrivalLocal: '2020-01-02T08:00' })).expect(400);
    expect(res.body.code).toBe('DEPARTURE_IN_PAST');
  });

  it('FLT-03: rejects an arrival that is not after the departure (compared in UTC)', async () => {
    const res = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'MS804', arrivalLocal: '2030-06-09T08:00' })).expect(400);
    expect(res.body.code).toBe('ARRIVAL_NOT_AFTER_DEPARTURE');
  });

  it('GEN-02: rejects a bad format, a date that does not exist, and unknown fields', async () => {
    const bad = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'x', departureLocal: 'tomorrow' })).expect(400);
    expect(bad.body.code).toBe('VALIDATION_FAILED');
    const fake = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'MS805', departureLocal: '2030-02-31T08:00' })).expect(400);
    expect(fake.body.code).toBe('INVALID_DATE_TIME');
    await t.http.post('/api/flights').set(...moderator).send({ ...body({ flightNumber: 'MS806' }), airlineId: new Types.ObjectId().toString() }).expect(400);
  });

  it('only an airline moderator can create flights (403 for a normal user, 401 without login)', async () => {
    const forbidden = await t.http.post('/api/flights').set(...normalUser).send(body({ flightNumber: 'MS807' })).expect(403);
    expect(forbidden.body.code).toBe('ROLE_NOT_ALLOWED');
    await t.http.post('/api/flights').send(body({ flightNumber: 'MS808' })).expect(401);
  });

  it('a deactivated airline cannot create flights (409 AIRLINE_INACTIVE)', async () => {
    await t.connection.model('Airline').updateOne({ _id: airlineId }, { $set: { isActive: false } });
    const res = await t.http.post('/api/flights').set(...moderator).send(body({ flightNumber: 'MS809' })).expect(409);
    expect(res.body.code).toBe('AIRLINE_INACTIVE');
    await t.connection.model('Airline').updateOne({ _id: airlineId }, { $set: { isActive: true } });
  });
});
