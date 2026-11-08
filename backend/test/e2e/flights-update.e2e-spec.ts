// Owner: Member 3. FLT-05: PATCH /api/flights/:id.
import { Types } from 'mongoose';
import { FlightStatus, ProviderType, Role } from '../../src/common/enums';
import { seedReferenceData } from '../../src/seed/reference-data.seed';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Edit flight (FLT-05)', () => {
  let t: TestApp;
  let airlineId: string;
  let arrCode: string;
  let otherCode: string;
  let moderator: ReturnType<typeof asUser>;
  let otherModerator: ReturnType<typeof asUser>;
  let normalUser: ReturnType<typeof asUser>;
  let counter = 0;

  async function createFlight(flightNumber: string, departureLocal = '2030-06-10T08:00') {
    counter += 1;
    const next = new Date(departureLocal + ':00Z');
    next.setUTCDate(next.getUTCDate() + 1);
    const arrivalLocal = next.toISOString().slice(0, 16);
    const res = await t.http
      .post('/api/flights')
      .set(...moderator)
      .send({ flightNumber, departureAirport: 'CAI', arrivalAirport: arrCode, departureLocal, arrivalLocal })
      .expect(201);
    return res.body as { _id: string; departureAt: string; arrivalAt: string };
  }

  const patch = (flightId: string, body: object, as = moderator) =>
    t.http.patch(`/api/flights/${flightId}`).set(...as).send(body);

  async function addBooking(flightId: string, userId: string, status: string) {
    await t.connection.collection('flight_bookings').insertOne({
      userId: new Types.ObjectId(userId),
      status,
      segments: [{ flightId: new Types.ObjectId(flightId) }],
    });
  }

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    await seedReferenceData(t.connection);
    await t.connection.model('Flight').syncIndexes();
    const airline = await t.connection.model('Airline').create({ name: 'Edit Air', code: 'EA' });
    airlineId = String(airline._id);

    const airports = await t.connection.collection('airports').find().toArray();
    const others = airports.filter((a) => String(a._id) !== 'CAI');
    arrCode = String(others[0]._id);
    otherCode = String(others[1]._id);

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

  it('FLT-05: edits the local departure time and stores it in UTC, recomputing the local date', async () => {
    const flight = await createFlight('ED101');
    const res = await patch(flight._id, { departureLocal: '2030-06-11T09:30', arrivalLocal: '2030-06-12T10:00' }).expect(200);
    expect(res.body).toMatchObject({ departureLocal: '2030-06-11T09:30', arrivalLocal: '2030-06-12T10:00' });
    expect(res.body.departureAt).not.toBe(flight.departureAt);
    const stored = await t.connection.collection('flights').findOne({ _id: new Types.ObjectId(flight._id) });
    expect(stored!.departureLocalDate).toBe('2030-06-11');
  });

  it('FLT-05: can change the airports while the flight has no booking', async () => {
    const flight = await createFlight('ED102');
    const res = await patch(flight._id, { arrivalAirport: otherCode }).expect(200);
    expect(res.body.arrivalAirport).toBe(otherCode);
  });

  it('FLT-05: airports are locked once the flight has a booking (409), but times can still change', async () => {
    const flight = await createFlight('ED103');
    await addBooking(flight._id, new Types.ObjectId().toString(), 'CONFIRMED');
    const locked = await patch(flight._id, { arrivalAirport: otherCode }).expect(409);
    expect(locked.body.code).toBe('AIRPORTS_LOCKED');
    await patch(flight._id, { departureLocal: '2030-06-10T10:00' }).expect(200);
  });

  it('FLT-05: a cancelled or expired booking does not lock the airports', async () => {
    const flight = await createFlight('ED104');
    await addBooking(flight._id, new Types.ObjectId().toString(), 'CANCELLED');
    await addBooking(flight._id, new Types.ObjectId().toString(), 'EXPIRED');
    await patch(flight._id, { arrivalAirport: otherCode }).expect(200);
  });

  it('FLT-05: a time change notifies passengers with Confirmed bookings only', async () => {
    const flight = await createFlight('ED105');
    const confirmedUser = new Types.ObjectId().toString();
    const pendingUser = new Types.ObjectId().toString();
    const cancelledUser = new Types.ObjectId().toString();
    await addBooking(flight._id, confirmedUser, 'CONFIRMED');
    await addBooking(flight._id, pendingUser, 'PENDING_PAYMENT');
    await addBooking(flight._id, cancelledUser, 'CANCELLED');

    await patch(flight._id, { departureLocal: '2030-06-10T11:00' }).expect(200);

    const asPassenger = (id: string) => asUser({ id, email: `${id}@test.com`, role: Role.USER });
    const confirmed = await t.http.get('/api/notifications').set(...asPassenger(confirmedUser)).expect(200);
    expect(confirmed.body.items).toHaveLength(1);
    expect(confirmed.body.items[0].type).toBe('FLIGHT_SCHEDULE_CHANGED');
    const pending = await t.http.get('/api/notifications').set(...asPassenger(pendingUser)).expect(200);
    expect(pending.body.items).toHaveLength(0);
    const cancelled = await t.http.get('/api/notifications').set(...asPassenger(cancelledUser)).expect(200);
    expect(cancelled.body.items).toHaveLength(0);
  });

  it('FLT-05: no notification when the times do not actually change', async () => {
    const flight = await createFlight('ED106');
    const passenger = new Types.ObjectId().toString();
    await addBooking(flight._id, passenger, 'CONFIRMED');
    await patch(flight._id, { departureLocal: '2030-06-10T08:00' }).expect(200);
    const res = await t.http
      .get('/api/notifications')
      .set(...asUser({ id: passenger, email: 'p@test.com', role: Role.USER }))
      .expect(200);
    expect(res.body.items).toHaveLength(0);
  });

  it('FLT-03 rules still apply on edit: past departure, arrival not after departure, same or unknown airports', async () => {
    const flight = await createFlight('ED107');
    expect((await patch(flight._id, { departureLocal: '2020-01-01T08:00' }).expect(400)).body.code).toBe('DEPARTURE_IN_PAST');
    expect((await patch(flight._id, { arrivalLocal: '2030-06-09T08:00' }).expect(400)).body.code).toBe('ARRIVAL_NOT_AFTER_DEPARTURE');
    expect((await patch(flight._id, { arrivalAirport: 'CAI' }).expect(400)).body.code).toBe('SAME_AIRPORTS');
    expect((await patch(flight._id, { arrivalAirport: 'ZZZ' }).expect(400)).body.code).toBe('UNKNOWN_AIRPORT');
    expect((await patch(flight._id, { departureLocal: '2030-02-31T08:00' }).expect(400)).body.code).toBe('INVALID_DATE_TIME');
  });

  it('FLT-03: moving a flight onto a date where the same flight number exists is a 409 DUPLICATE', async () => {
    await createFlight('ED108', '2030-07-01T08:00');
    const second = await createFlight('ED108', '2030-07-02T08:00');
    const res = await patch(second._id, { departureLocal: '2030-07-01T09:00', arrivalLocal: '2030-07-02T09:00' }).expect(409);
    expect(res.body.code).toBe('DUPLICATE');
  });

  it('GEN-02: rejects an empty body, a bad format and unknown fields', async () => {
    const flight = await createFlight('ED109');
    expect((await patch(flight._id, {}).expect(400)).body.code).toBe('NOTHING_TO_UPDATE');
    expect((await patch(flight._id, { departureLocal: 'tomorrow' }).expect(400)).body.code).toBe('VALIDATION_FAILED');
    await patch(flight._id, { flightNumber: 'XX1' }).expect(400);
    await patch(flight._id, { status: 'DEPARTED' }).expect(400);
  });

  it('only the moderator of the flight\'s own airline can edit it (403 / 401), 404 for an unknown flight', async () => {
    const flight = await createFlight('ED110');
    expect((await patch(flight._id, { departureLocal: '2030-06-10T09:00' }, otherModerator).expect(403)).body.code).toBe('PROVIDER_NOT_ASSIGNED');
    expect((await patch(flight._id, { departureLocal: '2030-06-10T09:00' }, normalUser).expect(403)).body.code).toBe('ROLE_NOT_ALLOWED');
    await t.http.patch(`/api/flights/${flight._id}`).send({ departureLocal: '2030-06-10T09:00' }).expect(401);
    expect((await patch(String(new Types.ObjectId()), { departureLocal: '2030-06-10T09:00' }).expect(404)).body.code).toBe('FLIGHT_NOT_FOUND');
  });

  it('FLT-30: a Cancelled or Departed flight cannot be edited (409 FLIGHT_NOT_EDITABLE)', async () => {
    const flight = await createFlight('ED111');
    await t.connection.collection('flights').updateOne({ _id: new Types.ObjectId(flight._id) }, { $set: { status: FlightStatus.CANCELLED } });
    expect((await patch(flight._id, { departureLocal: '2030-06-10T09:00' }).expect(409)).body.code).toBe('FLIGHT_NOT_EDITABLE');
    await t.connection.collection('flights').updateOne({ _id: new Types.ObjectId(flight._id) }, { $set: { status: FlightStatus.DEPARTED } });
    expect((await patch(flight._id, { departureLocal: '2030-06-10T09:00' }).expect(409)).body.code).toBe('FLIGHT_NOT_EDITABLE');
  });
});
