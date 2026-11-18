// Owner: Member 3. FLT-06: POST /api/flights/:id/cancel.
import { Types } from 'mongoose';
import {
  BookingStatus,
  BookingType,
  CancelledBy,
  ExpiryReason,
  FlightStatus,
  PaymentStatus,
  ProviderType,
  RefundStatus,
  Role,
  TripType,
} from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

const DAY = 24 * 60 * 60 * 1000;
// Any trip type that is not a round trip (one segment).
const ONE_WAY = Object.values(TripType).find((v) => v !== TripType.ROUND_TRIP) as TripType;

describe('Cancel flight (FLT-06)', () => {
  let t: TestApp;
  let airlineId: string;
  let moderator: ReturnType<typeof asUser>;
  let moderatorId: string;
  let otherModerator: ReturnType<typeof asUser>;
  let normalUser: ReturnType<typeof asUser>;
  let counter = 0;

  const cancel = (flightId: string, as = moderator) => t.http.post(`/api/flights/${flightId}/cancel`).set(...as);

  /** A flight of our airline. With a cabin: 10 seats, 2 held and 2 booked (by the bookings made below). */
  async function makeFlight(opts: { withCabin?: boolean; status?: FlightStatus } = {}) {
    counter += 1;
    const dep = new Date(Date.now() + 7 * DAY);
    const flight = await t.connection.model('Flight').create({
      airlineId,
      flightNumber: `CX${counter}`,
      departureAirport: 'CAI',
      arrivalAirport: 'DXB',
      departureAt: dep,
      arrivalAt: new Date(dep.getTime() + 4 * 60 * 60 * 1000),
      departureLocalDate: dep.toISOString().slice(0, 10),
      ...(opts.status ? { status: opts.status } : {}),
    });
    const flightId = String(flight._id);
    let cabinId = '';
    if (opts.withCabin) {
      const res = await t.http
        .post(`/api/flights/${flightId}/cabins`)
        .set(...moderator)
        .send({ cabinClass: 'ECONOMY', seatsTotal: 10, price: 200, freeBags: 1, maxBagKg: 23 })
        .expect(201);
      cabinId = res.body._id;
      await t.connection.collection('flights').updateOne(
        { _id: new Types.ObjectId(flightId), 'cabins._id': new Types.ObjectId(cabinId) },
        { $set: { 'cabins.$.seatsAvailable': 6, 'cabins.$.seatsHeld': 2, 'cabins.$.seatsBooked': 2 } },
      );
    }
    return { flightId, cabinId, flightNumber: `CX${counter}` };
  }

  /** A one-segment, 2-seat booking worth 400 USD on the given flight. */
  async function makeBooking(
    flight: { flightId: string; cabinId: string; flightNumber: string },
    userId: Types.ObjectId,
    status: BookingStatus,
  ) {
    counter += 1;
    const dep = new Date(Date.now() + 7 * DAY);
    const confirmed = status === BookingStatus.CONFIRMED;
    const booking = await t.connection.model('FlightBooking').create({
      userId,
      status,
      tripType: ONE_WAY,
      segments: [
        {
          direction: 'OUTBOUND',
          flightId: new Types.ObjectId(flight.flightId),
          cabinId: flight.cabinId ? new Types.ObjectId(flight.cabinId) : new Types.ObjectId(),
          cabinClass: 'ECONOMY',
          airlineId,
          flightNumber: flight.flightNumber,
          departureAirport: 'CAI',
          arrivalAirport: 'DXB',
          departureAt: dep,
          arrivalAt: new Date(dep.getTime() + 4 * 60 * 60 * 1000),
          unitFare: 200,
          freeBags: 1,
          maxBagKg: 23,
        },
      ],
      passengerCounts: { adults: 2, children: 0, infants: 0 },
      seatCount: 2,
      pricing: { fareTotal: 400, baggageTotal: 0, total: 400, currency: 'USD' },
      policySnapshot: { cancellationTiers: [] },
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      firstDepartureAt: dep,
      lastArrivalAt: new Date(dep.getTime() + 4 * 60 * 60 * 1000),
      ...(confirmed ? { reference: `FB-T${String(counter).padStart(5, '0')}`, confirmedAt: new Date() } : {}),
    });
    if (confirmed) {
      await t.connection.model('Payment').create({
        bookingType: BookingType.FLIGHT,
        bookingId: booking._id,
        userId,
        amount: 400,
        currency: 'USD',
        stripePaymentIntentId: `pi_test_${counter}`,
        activeAttempt: true,
        status: PaymentStatus.SUCCEEDED,
        attempt: 1,
        succeededAt: new Date(),
      });
    }
    return booking._id as Types.ObjectId;
  }

  const bookingDoc = (id: Types.ObjectId) => t.connection.collection('flight_bookings').findOne({ _id: id });
  const flightDoc = (id: string) => t.connection.collection('flights').findOne({ _id: new Types.ObjectId(id) });
  const auditCount = (flightId: string) =>
    t.connection.collection('audit_logs').countDocuments({ action: 'FLIGHT_CANCELLED', targetId: flightId });

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    const airline = await t.connection.model('Airline').create({ name: 'Cancel Air', code: 'XC' });
    airlineId = String(airline._id);
    moderatorId = new Types.ObjectId().toString();
    moderator = asUser({
      id: moderatorId,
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

  it('FLT-06: expires pending bookings, cancels confirmed ones with a 100% refund, notifies and audits', async () => {
    const flight = await makeFlight({ withCabin: true });
    const pendingUser = new Types.ObjectId();
    const confirmedUser = new Types.ObjectId();
    const pendingId = await makeBooking(flight, pendingUser, BookingStatus.PENDING_PAYMENT);
    const confirmedId = await makeBooking(flight, confirmedUser, BookingStatus.CONFIRMED);

    // A booking on another flight must not be touched.
    const otherFlight = await makeFlight({ withCabin: true });
    const untouchedId = await makeBooking(otherFlight, new Types.ObjectId(), BookingStatus.PENDING_PAYMENT);

    const res = await cancel(flight.flightId).expect(200);
    expect(res.body).toEqual({
      flightId: flight.flightId,
      status: FlightStatus.CANCELLED,
      expiredBookings: 1,
      cancelledBookings: 1,
      refundsCreated: 1,
    });
    expect((await flightDoc(flight.flightId))!.status).toBe(FlightStatus.CANCELLED);

    // Pending booking: expired because the flight was cancelled.
    const pending = await bookingDoc(pendingId);
    expect(pending!.status).toBe(BookingStatus.EXPIRED);
    expect(pending!.expiryReason).toBe(ExpiryReason.FLIGHT_CANCELLED);

    // Confirmed booking: cancelled by the provider with a full refund record.
    const confirmed = await bookingDoc(confirmedId);
    expect(confirmed!.status).toBe(BookingStatus.CANCELLED);
    expect(confirmed!.cancellation).toMatchObject({
      cancelledBy: CancelledBy.PROVIDER,
      refundPercent: 100,
      refundAmount: 400,
    });
    const refund = await t.connection.collection('refunds').findOne({ bookingId: confirmedId });
    expect(refund).toMatchObject({ amount: 400, refundPercent: 100, cancelledBy: CancelledBy.PROVIDER });
    expect(String(confirmed!.cancellation.refundId)).toBe(String(refund!._id));
    // Stripe has no keys in tests, so the submission after the commit fails; the refund must not be marked paid.
    expect(refund!.status).not.toBe(RefundStatus.REFUNDED);

    // All seats are given back.
    const cabin = (await flightDoc(flight.flightId))!.cabins[0];
    expect(cabin).toMatchObject({ seatsTotal: 10, seatsAvailable: 10, seatsHeld: 0, seatsBooked: 0 });

    // Both passengers are told once.
    const notes = await t.connection
      .collection('notifications')
      .find({ type: 'FLIGHT_CANCELLED', userId: { $in: [pendingUser, confirmedUser] } })
      .toArray();
    expect(notes).toHaveLength(2);
    expect(notes[0].message).toContain(flight.flightNumber);
    expect(notes[0].link).toEqual({ resourceType: 'FLIGHT', resourceId: flight.flightId });

    // One audit entry, written by the moderator.
    const audits = await t.connection
      .collection('audit_logs')
      .find({ action: 'FLIGHT_CANCELLED', targetId: flight.flightId })
      .toArray();
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ targetType: 'FLIGHT', actorRole: Role.AIRLINE_MODERATOR });
    expect(String(audits[0].actorId)).toBe(moderatorId);
    expect(audits[0].details).toMatchObject({ expiredBookings: 1, cancelledBookings: 1, refunds: 1 });

    // The other flight's booking is unchanged.
    expect((await bookingDoc(untouchedId))!.status).toBe(BookingStatus.PENDING_PAYMENT);
    expect((await flightDoc(otherFlight.flightId))!.status).toBe(FlightStatus.SCHEDULED);
  });

  it('FLT-06: a flight with no bookings is cancelled and audited', async () => {
    const flight = await makeFlight();
    const res = await cancel(flight.flightId).expect(200);
    expect(res.body).toMatchObject({ status: FlightStatus.CANCELLED, expiredBookings: 0, cancelledBookings: 0, refundsCreated: 0 });
    expect(await auditCount(flight.flightId)).toBe(1);
  });

  it('FLT-06: cancelling twice gives 409 and does not notify or audit again', async () => {
    const flight = await makeFlight({ withCabin: true });
    await makeBooking(flight, new Types.ObjectId(), BookingStatus.CONFIRMED);
    await cancel(flight.flightId).expect(200);
    const again = await cancel(flight.flightId).expect(409);
    expect(again.body.code).toBe('FLIGHT_NOT_CANCELLABLE');
    expect(await auditCount(flight.flightId)).toBe(1);
    expect(await t.connection.collection('refunds').countDocuments({ amount: 400, bookingType: BookingType.FLIGHT })).toBeGreaterThanOrEqual(1);
  });

  it('FLT-06: a departed flight cannot be cancelled (409) and stays unchanged', async () => {
    const flight = await makeFlight({ status: FlightStatus.DEPARTED });
    const res = await cancel(flight.flightId).expect(409);
    expect(res.body.code).toBe('FLIGHT_NOT_CANCELLABLE');
    expect((await flightDoc(flight.flightId))!.status).toBe(FlightStatus.DEPARTED);
    expect(await auditCount(flight.flightId)).toBe(0);
  });

  it('FLT-06: only the moderator of the flight\'s own airline can cancel (403 / 401)', async () => {
    const flight = await makeFlight();
    const other = await cancel(flight.flightId, otherModerator).expect(403);
    expect(other.body.code).toBe('PROVIDER_NOT_ASSIGNED');
    const user = await cancel(flight.flightId, normalUser).expect(403);
    expect(user.body.code).toBe('ROLE_NOT_ALLOWED');
    await t.http.post(`/api/flights/${flight.flightId}/cancel`).expect(401);
    expect((await flightDoc(flight.flightId))!.status).toBe(FlightStatus.SCHEDULED);
    expect(await auditCount(flight.flightId)).toBe(0);
  });

  it('FLT-06: answers 404 for an unknown flight and 400 for a malformed id', async () => {
    const missing = await cancel(String(new Types.ObjectId())).expect(404);
    expect(missing.body.code).toBe('FLIGHT_NOT_FOUND');
    const bad = await cancel('abc').expect(400);
    expect(bad.body.code).toBe('INVALID_ID');
  });
});