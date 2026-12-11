import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, CabinClass, FlightStatus, Role, TripType } from '../../src/common/enums';
import { FlightBooking, FlightBookingDocument } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import { Airline, AirlineDocument } from '../../src/flights/schemas/airline.schema';
import { Flight, FlightDocument } from '../../src/flights/schemas/flight.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Flight booking hold (FLT-22)', () => {
  let t: TestApp;
  let airlines: Model<AirlineDocument>;
  let flights: Model<FlightDocument>;
  let bookings: Model<FlightBookingDocument>;
  let flightBookings: FlightBookingsService;
  let airlineCounter = 0;
  let flightCounter = 0;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    airlines = t.app.get(getModelToken(Airline.name));
    flights = t.app.get(getModelToken(Flight.name));
    bookings = t.app.get(getModelToken(FlightBooking.name));
    flightBookings = t.app.get(FlightBookingsService);
  });

  afterAll(async () => {
    await t.close();
  });

  it('requires authentication and documents the protected FLT-22 route', async () => {
    await t.http.post('/api/flight-bookings/hold').send(validHold()).expect(401);

    const docs = await t.http.get('/api/docs-json').expect(200);
    expect(docs.body.paths['/api/flight-bookings/hold'].post.summary).toBe('FLT-22: Hold seats');
    expect(docs.body.paths['/api/flight-bookings/hold'].post.security).toEqual([{ cookie: [] }]);
  });

  it('rejects moderators from holding flight bookings', async () => {
    const { flight } = await createFlight(2);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(
        ...asUser({
          id: new Types.ObjectId().toString(),
          email: 'moderator@travel.test',
          role: Role.AIRLINE_MODERATOR,
        }),
      )
      .send(validHold(String(flight._id), String(flight.cabins[0]._id)))
      .expect(403);

    expect(response.body.code).toBe('ROLE_NOT_ALLOWED');
    const storedFlight = await flights.findById(flight._id).lean();
    expect(storedFlight?.cabins[0]).toMatchObject({ seatsAvailable: 2, seatsHeld: 0 });
    expect(await bookings.countDocuments({ 'segments.flightId': flight._id })).toBe(0);
  });

  it('holds a one-way booking and stores a preliminary EGP snapshot', async () => {
    const user = makeUser();
    const { flight } = await createFlight(4);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(user))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 1, infants: 0 }))
      .expect(201);

    expect(response.body).toMatchObject({
      status: BookingStatus.PENDING_PAYMENT,
      tripType: TripType.ONE_WAY,
      passengerCounts: { adults: 1, children: 1, infants: 0 },
      seatCount: 2,
      pricing: { fareTotal: 400, baggageTotal: 0, total: 400, currency: 'EGP' },
    });
    expect(new Date(response.body.expiresAt).getTime()).toBeGreaterThan(Date.now());

    const storedFlight = await flights.findById(flight._id).lean();
    expect(storedFlight?.cabins[0]).toMatchObject({ seatsAvailable: 2, seatsHeld: 2, seatsBooked: 0 });
    const storedBooking = await bookings.findById(response.body.id).lean();
    expect(storedBooking).toMatchObject({
      status: BookingStatus.PENDING_PAYMENT,
      seatCount: 2,
      pricing: { total: 400, currency: 'EGP' },
    });
  });

  it('returns the inventory error code when the cabin cannot hold the seats', async () => {
    const { flight } = await createFlight(0);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id)))
      .expect(409);

    expect(response.body.code).toBe('NOT_ENOUGH_SEATS');
  });

  it('holds exactly five of twenty concurrent one-seat requests', async () => {
    const { flight } = await createFlight(5);
    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        t.http
          .post('/api/flight-bookings/hold')
          .set(...asUser(makeUser()))
          .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 0, infants: 0 })),
      ),
    );

    expect(responses.filter((response) => response.status === 201)).toHaveLength(5);
    expect(
      responses
        .filter((response) => response.status === 409)
        .every((response) => response.body.code === 'NOT_ENOUGH_SEATS'),
    ).toBe(true);
    const storedFlight = await flights.findById(flight._id).lean();
    expect(storedFlight?.cabins[0].seatsAvailable).toBe(0);
    expect(storedFlight?.cabins[0].seatsHeld).toBe(5);
    expect(storedFlight?.cabins[0].seatsAvailable).toBeGreaterThanOrEqual(0);
    expect(await bookings.countDocuments({ 'segments.flightId': flight._id })).toBe(5);
  });

  it('rolls back both legs when the return leg has no seats', async () => {
    const outbound = await createFlight(5);
    const inbound = await createFlight(0);
    await flights.updateOne(
      { _id: inbound.flight._id },
      {
        $set: {
          departureAirport: 'LHR',
          arrivalAirport: 'CAI',
          departureAt: new Date(Date.now() + 26 * 60 * 60_000),
          arrivalAt: new Date(Date.now() + 27 * 60 * 60_000),
        },
      },
    );
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send({
        tripType: TripType.ROUND_TRIP,
        segments: [
          { flightId: String(outbound.flight._id), cabinId: String(outbound.flight.cabins[0]._id) },
          { flightId: String(inbound.flight._id), cabinId: String(inbound.flight.cabins[0]._id) },
        ],
        passengerCounts: { adults: 1, children: 0, infants: 0 },
      })
      .expect(409);

    expect(response.body.code).toBe('NOT_ENOUGH_SEATS');
    expect((await flights.findById(outbound.flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 5,
      seatsHeld: 0,
    });
    expect((await flights.findById(inbound.flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 0,
      seatsHeld: 0,
    });
    expect(await bookings.countDocuments({ 'segments.flightId': outbound.flight._id })).toBe(0);
  });

  it('does not take a seat for an infant', async () => {
    const { flight } = await createFlight(2);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 0, infants: 1 }))
      .expect(201);

    expect(response.body.seatCount).toBe(1);
    expect((await flights.findById(flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 1,
      seatsHeld: 1,
    });
  });

  it('returns 404 when another user requests the hold-created booking', async () => {
    const owner = makeUser();
    const { flight } = await createFlight(2);
    const held = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(owner))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 0, infants: 0 }))
      .expect(201);

    const response = await t.http
      .get(`/api/flight-bookings/${held.body.id}`)
      .set(...asUser(makeUser()))
      .expect(404);
    expect(response.body.code).toBe('FLIGHT_BOOKING_NOT_FOUND');
  });

  it('rejects a hold for an inactive airline', async () => {
    const { airline, flight } = await createFlight(2);
    await airlines.updateOne({ _id: airline._id }, { $set: { isActive: false } });

    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 0, infants: 0 }))
      .expect(409);
    expect(response.body.code).toBe('AIRLINE_INACTIVE');
  });

  it('rejects a one-way request with two segments', async () => {
    const first = await createFlight(2);
    const second = await createFlight(2);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send({
        tripType: TripType.ONE_WAY,
        segments: [
          { flightId: String(first.flight._id), cabinId: String(first.flight.cabins[0]._id) },
          { flightId: String(second.flight._id), cabinId: String(second.flight.cabins[0]._id) },
        ],
        passengerCounts: { adults: 1, children: 0, infants: 0 },
      })
      .expect(400);
    expect(response.body.code).toBe('INVALID_SEGMENTS');
  });

  it('rejects a return flight before outbound arrival without holding seats', async () => {
    const outbound = await createFlight(2);
    const returning = await createFlight(2);
    const now = Date.now();
    await flights.updateOne({ _id: outbound.flight._id }, { $set: { arrivalAt: new Date(now + 26 * 60 * 60_000) } });
    await flights.updateOne(
      { _id: returning.flight._id },
      {
        $set: {
          departureAirport: 'LHR',
          arrivalAirport: 'CAI',
          departureAt: new Date(now + 24 * 60 * 60_000),
          arrivalAt: new Date(now + 25 * 60 * 60_000),
        },
      },
    );

    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(roundTripHold(outbound.flight, returning.flight))
      .expect(400);

    expect(response.body.code).toBe('RETURN_BEFORE_OUTBOUND');
    expect((await flights.findById(outbound.flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 2,
      seatsHeld: 0,
    });
    expect((await flights.findById(returning.flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 2,
      seatsHeld: 0,
    });
  });

  it('rejects a non-reverse return route without holding seats', async () => {
    const outbound = await createFlight(2);
    const returning = await createFlight(2);
    await flights.updateOne(
      { _id: returning.flight._id },
      {
        $set: {
          departureAt: new Date(Date.now() + 26 * 60 * 60_000),
          arrivalAt: new Date(Date.now() + 27 * 60 * 60_000),
        },
      },
    );
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(roundTripHold(outbound.flight, returning.flight))
      .expect(400);

    expect(response.body.code).toBe('RETURN_NOT_REVERSE_ROUTE');
    expect((await flights.findById(outbound.flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 2,
      seatsHeld: 0,
    });
    expect((await flights.findById(returning.flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 2,
      seatsHeld: 0,
    });
  });

  it('rejects the same flight for both round-trip legs without holding seats', async () => {
    const { flight } = await createFlight(2);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(roundTripHold(flight, flight))
      .expect(400);

    expect(response.body.code).toBe('RETURN_SAME_FLIGHT');
    expect((await flights.findById(flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 2,
      seatsHeld: 0,
    });
  });

  it('rejects more infants than adults', async () => {
    const { flight } = await createFlight(2);
    const response = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(makeUser()))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 0, infants: 2 }))
      .expect(400);
    expect(response.body.code).toBe('BAD_REQUEST');
  });

  it('expires a stale hold once, releases its seats, and returns it as expired', async () => {
    const user = makeUser();
    const { flight } = await createFlight(2);
    const held = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(user))
      .send(validHold(String(flight._id), String(flight.cabins[0]._id), { adults: 1, children: 0, infants: 0 }))
      .expect(201);
    await bookings.updateOne({ _id: held.body.id }, { $set: { expiresAt: new Date(Date.now() - 1) } });

    await expect(flightBookings.expireIfStale(held.body.id, new Date())).resolves.toBe(true);
    await expect(flightBookings.expireIfStale(held.body.id, new Date())).resolves.toBe(false);
    expect((await flights.findById(flight._id).lean())?.cabins[0]).toMatchObject({
      seatsAvailable: 2,
      seatsHeld: 0,
    });

    const response = await t.http
      .get(`/api/flight-bookings/${held.body.id}`)
      .set(...asUser(user))
      .expect(200);
    expect(response.body.status).toBe(BookingStatus.EXPIRED);
    expect(response.body.group).toBe('EXPIRED');
  });

  async function createFlight(seatsAvailable: number) {
    const airline = await airlines.create({
      name: `Hold Air ${airlineCounter}`,
      code: `H${String(airlineCounter++).padStart(2, '0')}`,
      baggagePolicy: { extraBagPrice: 20, maxExtraBags: 2 },
      cancellationPolicy: { tiers: [] },
      isActive: true,
    });
    const flight = await flights.create({
      airlineId: airline._id,
      flightNumber: `HF${String(flightCounter++).padStart(5, '0')}`,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureAt: new Date(Date.now() + 86_400_000),
      arrivalAt: new Date(Date.now() + 90_000_000),
      departureLocalDate: '2026-12-01',
      status: FlightStatus.SCHEDULED,
      cabins: [
        {
          _id: new Types.ObjectId(),
          cabinClass: CabinClass.ECONOMY,
          seatsTotal: Math.max(1, seatsAvailable),
          seatsAvailable,
          seatsHeld: 0,
          seatsBooked: Math.max(1, seatsAvailable) - seatsAvailable,
          price: 200,
          freeBags: 1,
          maxBagKg: 23,
        },
      ],
    });
    return { airline, flight };
  }
});

function makeUser(): AuthUser {
  return { id: new Types.ObjectId().toString(), email: 'hold@travel.test', role: Role.USER };
}

function validHold(
  flightId = new Types.ObjectId().toString(),
  cabinId = new Types.ObjectId().toString(),
  passengerCounts = { adults: 1, children: 1, infants: 0 },
) {
  return {
    tripType: TripType.ONE_WAY,
    segments: [{ flightId, cabinId }],
    passengerCounts,
  };
}

function roundTripHold(outbound: FlightDocument, returning: FlightDocument) {
  return {
    tripType: TripType.ROUND_TRIP,
    segments: [
      { flightId: String(outbound._id), cabinId: String(outbound.cabins[0]._id) },
      { flightId: String(returning._id), cabinId: String(returning.cabins[0]._id) },
    ],
    passengerCounts: { adults: 1, children: 0, infants: 0 },
  };
}
