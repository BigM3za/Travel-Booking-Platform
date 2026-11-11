// Owner: Member 3. FLT-17, FLT-30, GEN-06: GET /api/flights/:id.
import { Types } from 'mongoose';
import { CabinClass, FlightStatus } from '../../src/common/enums';
import { localDateOf, utcToLocal } from '../../src/common/time';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { createTestApp, TestApp } from '../utils/test-app';

describe('Flight details (FLT-17, FLT-30, GEN-06)', () => {
  let t: TestApp;
  let airlineId: string;
  let bareAirlineId: string;
  let depTz: string;
  let arrTz: string;
  let arrCode: string;
  let counter = 0;

  const departureAt = new Date('2030-06-10T05:00:00Z');
  const arrivalAt = new Date('2030-06-10T09:00:00Z'); // exactly 240 minutes later

  async function makeFlight(overrides: Record<string, unknown> = {}, airline = airlineId) {
    counter += 1;
    const flight = await t.connection.model('Flight').create({
      airlineId: airline,
      flightNumber: `FD${counter}`,
      departureAirport: 'CAI',
      arrivalAirport: arrCode,
      departureAt,
      arrivalAt,
      departureLocalDate: localDateOf(departureAt, depTz),
      cabins: [
        // Business first on purpose: the response must order Economy before Business.
        { cabinClass: CabinClass.BUSINESS, seatsTotal: 4, seatsAvailable: 4, price: 900, freeBags: 2, maxBagKg: 32 },
        { cabinClass: CabinClass.ECONOMY, seatsTotal: 5, seatsAvailable: 3, seatsHeld: 2, price: 250, freeBags: 1, maxBagKg: 23 },
      ],
      ...overrides,
    });
    return String(flight._id);
  }

  beforeAll(async () => {
    t = await createTestApp();
    await seedReferenceData(t.connection);
    await t.connection.model('Flight').syncIndexes();

    const airports = await t.connection.collection('airports').find().toArray();
    const cai = airports.find((a) => String(a._id) === 'CAI')!;
    const other = airports.find((a) => String(a._id) !== 'CAI')!;
    depTz = cai.timezone as string;
    arrTz = other.timezone as string;
    arrCode = String(other._id);

    const airline = await t.connection.model('Airline').create({
      name: 'Details Air',
      code: 'DA',
      baggagePolicy: { extraBagPrice: 25, maxExtraBags: 2 },
      cancellationPolicy: {
        tiers: [
          { daysBefore: 0, refundPercent: 0 },
          { daysBefore: 14, refundPercent: 100 },
          { daysBefore: 7, refundPercent: 50 },
        ],
      },
    });
    airlineId = String(airline._id);
    const bare = await t.connection.model('Airline').create({ name: 'Bare Air', code: 'BA' });
    bareAirlineId = String(bare._id);
  });

  afterAll(async () => {
    await t.close();
  });

  it('FLT-17: returns the full details without login, with UTC and local times and the duration', async () => {
    const id = await makeFlight();
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    expect(res.body).toMatchObject({
      _id: id,
      status: 'SCHEDULED',
      bookable: true,
      airline: { _id: airlineId, name: 'Details Air', code: 'DA', logoUrl: null, isActive: true },
      durationMinutes: 240,
    });
    expect(res.body.flightNumber).toMatch(/^FD\d+$/);
    expect(res.body.departure).toMatchObject({
      at: departureAt.toISOString(),
      local: utcToLocal(departureAt, depTz),
      airport: { code: 'CAI', timezone: depTz },
    });
    expect(res.body.arrival).toMatchObject({
      at: arrivalAt.toISOString(),
      local: utcToLocal(arrivalAt, arrTz),
      airport: { code: arrCode, timezone: arrTz },
    });
  });

  it('FLT-17: lists each cabin with price, seats remaining and baggage, Economy before Business', async () => {
    const id = await makeFlight();
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    expect(res.body.cabins.map((c: { cabinClass: string }) => c.cabinClass)).toEqual(['ECONOMY', 'BUSINESS']);
    expect(res.body.cabins[0]).toMatchObject({
      cabinClass: 'ECONOMY',
      price: 250,
      seatsRemaining: 3, // total 5 - held 2
      seatsTotal: 5,
      baggage: { freeBags: 1, maxBagKg: 23 },
    });
    expect(res.body.cabins[1]).toMatchObject({
      cabinClass: 'BUSINESS',
      price: 900,
      seatsRemaining: 4,
      baggage: { freeBags: 2, maxBagKg: 32 },
    });
  });

  it('does not expose the held and booked counters to the public', async () => {
    const id = await makeFlight();
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    for (const cabin of res.body.cabins) {
      expect(cabin).not.toHaveProperty('seatsHeld');
      expect(cabin).not.toHaveProperty('seatsBooked');
      expect(cabin).not.toHaveProperty('seatsAvailable');
    }
  });

  it('FLT-09 / FLT-08: includes the airline cancellation tiers (highest first) and the extra bag policy', async () => {
    const id = await makeFlight();
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    expect(res.body.cancellationPolicy.tiers).toEqual([
      { daysBefore: 14, refundPercent: 100 },
      { daysBefore: 7, refundPercent: 50 },
      { daysBefore: 0, refundPercent: 0 },
    ]);
    expect(res.body.extraBagPolicy).toEqual({ extraBagPrice: 25, maxExtraBags: 2 });
  });

  it('shows no tiers and a null extra bag policy for an airline that set none', async () => {
    const id = await makeFlight({}, bareAirlineId);
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    expect(res.body.cancellationPolicy).toEqual({ tiers: [] });
    expect(res.body.extraBagPolicy).toBeNull();
  });

  it('FLT-30: a Cancelled or Departed flight is shown but is not bookable', async () => {
    const cancelled = await makeFlight({ status: FlightStatus.CANCELLED });
    const departed = await makeFlight({ status: FlightStatus.DEPARTED });
    const c = await t.http.get(`/api/flights/${cancelled}`).expect(200);
    expect(c.body).toMatchObject({ status: 'CANCELLED', bookable: false });
    const d = await t.http.get(`/api/flights/${departed}`).expect(200);
    expect(d.body).toMatchObject({ status: 'DEPARTED', bookable: false });
  });

  it('a flight whose departure has passed but is still Scheduled is not bookable', async () => {
    const past = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const id = await makeFlight({
      departureAt: past,
      arrivalAt: new Date(past.getTime() + 60 * 60 * 1000),
      departureLocalDate: localDateOf(past, depTz),
    });
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    expect(res.body).toMatchObject({ status: 'SCHEDULED', bookable: false });
  });

  it('ACC-15: a flight of a deactivated airline is not bookable', async () => {
    const id = await makeFlight();
    await t.connection.model('Airline').updateOne({ _id: airlineId }, { $set: { isActive: false } });
    const res = await t.http.get(`/api/flights/${id}`).expect(200);
    expect(res.body).toMatchObject({ bookable: false, airline: { isActive: false } });
    await t.connection.model('Airline').updateOne({ _id: airlineId }, { $set: { isActive: true } });
  });

  it('answers 404 for an unknown flight and 400 INVALID_ID for a malformed id', async () => {
    const missing = await t.http.get(`/api/flights/${new Types.ObjectId()}`).expect(404);
    expect(missing.body.code).toBe('FLIGHT_NOT_FOUND');
    const malformed = await t.http.get('/api/flights/not-an-id').expect(400);
    expect(malformed.body.code).toBe('INVALID_ID');
  });
});