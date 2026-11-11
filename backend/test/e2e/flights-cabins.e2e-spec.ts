// Owner: Member 3. FLT-04, FLT-05: POST /api/flights/:id/cabins and PATCH /api/flights/:id/cabins/:cabinId.
import { Types } from 'mongoose';
import { FlightStatus, ProviderType, Role } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Flight cabins (FLT-04, FLT-05)', () => {
  let t: TestApp;
  let airlineId: string;
  let moderator: ReturnType<typeof asUser>;
  let otherModerator: ReturnType<typeof asUser>;
  let normalUser: ReturnType<typeof asUser>;
  let counter = 0;

  const economy = (overrides: Record<string, unknown> = {}) => ({
    cabinClass: 'ECONOMY',
    seatsTotal: 5,
    price: 200,
    freeBags: 1,
    maxBagKg: 23,
    ...overrides,
  });

  async function makeFlight(extra: Record<string, unknown> = {}) {
    counter += 1;
    const dep = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const flight = await t.connection.model('Flight').create({
      airlineId,
      flightNumber: `TC${counter}`,
      departureAirport: 'CAI',
      arrivalAirport: 'DXB',
      departureAt: dep,
      arrivalAt: new Date(dep.getTime() + 4 * 60 * 60 * 1000),
      departureLocalDate: dep.toISOString().slice(0, 10),
      ...extra,
    });
    return String(flight._id);
  }

  const addCabin = (flightId: string, body: object, as = moderator) =>
    t.http.post(`/api/flights/${flightId}/cabins`).set(...as).send(body);
  const patchCabin = (flightId: string, cabinId: string, body: object, as = moderator) =>
    t.http.patch(`/api/flights/${flightId}/cabins/${cabinId}`).set(...as).send(body);

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    const airline = await t.connection.model('Airline').create({ name: 'Cabin Air', code: 'CA' });
    airlineId = String(airline._id);
    moderator = asUser({
      id: new Types.ObjectId().toString(),
      email: 'mod@test.com',
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: airlineId },
    });
    otherModerator = asUser({
      id: new Types.ObjectId().toString(),
      email: 'other@test.com',
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: new Types.ObjectId().toString() },
    });
    normalUser = asUser({ id: new Types.ObjectId().toString(), email: 'u@test.com', role: Role.USER });
  });

  afterAll(async () => {
    await t.close();
  });

  it('FLT-04: adds a cabin with all seats available and none held or booked', async () => {
    const flightId = await makeFlight();
    const res = await addCabin(flightId, economy()).expect(201);
    expect(res.body).toMatchObject({
      cabinClass: 'ECONOMY',
      seatsTotal: 5,
      seatsAvailable: 5,
      seatsHeld: 0,
      seatsBooked: 0,
      price: 200,
      freeBags: 1,
      maxBagKg: 23,
    });
    expect(typeof res.body._id).toBe('string');
  });

  it('FLT-04: each cabin class can be used only once per flight (409), other classes are fine', async () => {
    const flightId = await makeFlight();
    await addCabin(flightId, economy()).expect(201);
    const dup = await addCabin(flightId, economy({ seatsTotal: 9 })).expect(409);
    expect(dup.body.code).toBe('CABIN_CLASS_EXISTS');
    await addCabin(flightId, economy({ cabinClass: 'BUSINESS', price: 800 })).expect(201);
    const stored = await t.connection.collection('flights').findOne({ _id: new Types.ObjectId(flightId) });
    expect(stored!.cabins).toHaveLength(2);
  });

  it('FLT-04 / GEN-02: rejects bad values, an unknown cabin class and unknown fields', async () => {
    const flightId = await makeFlight();
    const bad = await addCabin(flightId, economy({ seatsTotal: 0, price: 0, freeBags: -1, maxBagKg: 0 })).expect(400);
    expect(bad.body.code).toBe('VALIDATION_FAILED');
    const fields = bad.body.details.map((d: { field: string }) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['seatsTotal', 'price', 'freeBags', 'maxBagKg']));
    await addCabin(flightId, economy({ cabinClass: 'LUXURY' })).expect(400);
    await addCabin(flightId, { ...economy(), seatsAvailable: 99 }).expect(400);
  });

  it('only the moderator of the flight\'s own airline can add cabins (403 / 401)', async () => {
    const flightId = await makeFlight();
    const other = await addCabin(flightId, economy(), otherModerator).expect(403);
    expect(other.body.code).toBe('PROVIDER_NOT_ASSIGNED');
    const user = await addCabin(flightId, economy(), normalUser).expect(403);
    expect(user.body.code).toBe('ROLE_NOT_ALLOWED');
    await t.http.post(`/api/flights/${flightId}/cabins`).send(economy()).expect(401);
  });

  it('answers 404 for an unknown flight and 409 for a cancelled flight', async () => {
    const missing = await addCabin(String(new Types.ObjectId()), economy()).expect(404);
    expect(missing.body.code).toBe('FLIGHT_NOT_FOUND');
    const cancelled = await makeFlight({ status: FlightStatus.CANCELLED });
    const res = await addCabin(cancelled, economy()).expect(409);
    expect(res.body.code).toBe('FLIGHT_NOT_EDITABLE');
  });

  it('FLT-05: edits price and baggage without touching the seats', async () => {
    const flightId = await makeFlight();
    const cabin = (await addCabin(flightId, economy()).expect(201)).body;
    const res = await patchCabin(flightId, cabin._id, { price: 250.5, freeBags: 2, maxBagKg: 30 }).expect(200);
    expect(res.body).toMatchObject({
      price: 250.5,
      freeBags: 2,
      maxBagKg: 30,
      seatsTotal: 5,
      seatsAvailable: 5,
    });
  });

  it('FLT-05: raises the seat count and keeps total = available + held + booked', async () => {
    const flightId = await makeFlight();
    const cabin = (await addCabin(flightId, economy()).expect(201)).body;
    const res = await patchCabin(flightId, cabin._id, { seatsTotal: 8 }).expect(200);
    expect(res.body).toMatchObject({ seatsTotal: 8, seatsAvailable: 8, seatsHeld: 0, seatsBooked: 0 });
  });

  it('FLT-05: lowers seats only down to the held + booked seats (409 SEATS_BELOW_BOOKED)', async () => {
    const flightId = await makeFlight();
    const cabin = (await addCabin(flightId, economy()).expect(201)).body;
    // Simulate 3 held seats (the booking module does this through CabinInventoryService.hold).
    await t.connection.collection('flights').updateOne(
      { _id: new Types.ObjectId(flightId), 'cabins._id': new Types.ObjectId(cabin._id) },
      { $set: { 'cabins.$.seatsAvailable': 2, 'cabins.$.seatsHeld': 3 } },
    );

    const ok = await patchCabin(flightId, cabin._id, { seatsTotal: 4 }).expect(200);
    expect(ok.body).toMatchObject({ seatsTotal: 4, seatsAvailable: 1, seatsHeld: 3 });
    await patchCabin(flightId, cabin._id, { seatsTotal: 3 }).expect(200);

    const tooLow = await patchCabin(flightId, cabin._id, { seatsTotal: 2, price: 999 }).expect(409);
    expect(tooLow.body.code).toBe('SEATS_BELOW_BOOKED');
    const after = (await patchCabin(flightId, cabin._id, { freeBags: 1 }).expect(200)).body;
    expect(after).toMatchObject({ seatsTotal: 3, seatsAvailable: 0, seatsHeld: 3, price: 200 });
  });

  it('FLT-05: rejects an empty body, a cabin class change, an unknown cabin, and other airlines', async () => {
    const flightId = await makeFlight();
    const cabin = (await addCabin(flightId, economy()).expect(201)).body;
    const empty = await patchCabin(flightId, cabin._id, {}).expect(400);
    expect(empty.body.code).toBe('NOTHING_TO_UPDATE');
    await patchCabin(flightId, cabin._id, { cabinClass: 'FIRST' }).expect(400);
    const missing = await patchCabin(flightId, String(new Types.ObjectId()), { price: 10 }).expect(404);
    expect(missing.body.code).toBe('CABIN_NOT_FOUND');
    await patchCabin(flightId, cabin._id, { price: 10 }, otherModerator).expect(403);
    await patchCabin(flightId, cabin._id, { price: 10 }, normalUser).expect(403);
  });

  it('FLT-05: a cancelled flight cannot be edited (409 FLIGHT_NOT_EDITABLE)', async () => {
    const flightId = await makeFlight();
    const cabin = (await addCabin(flightId, economy()).expect(201)).body;
    await t.connection.collection('flights').updateOne({ _id: new Types.ObjectId(flightId) }, { $set: { status: FlightStatus.CANCELLED } });
    const res = await patchCabin(flightId, cabin._id, { price: 10 }).expect(409);
    expect(res.body.code).toBe('FLIGHT_NOT_EDITABLE');
  });
});
