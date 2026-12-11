import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, CabinClass, FlightStatus, PassengerType, Role, TripType } from '../../src/common/enums';
import { FlightBooking, FlightBookingDocument } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { Airline, AirlineDocument } from '../../src/flights/schemas/airline.schema';
import { Flight, FlightDocument } from '../../src/flights/schemas/flight.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Flight booking passenger details (FLT-19, FLT-21)', () => {
  let t: TestApp;
  let airlines: Model<AirlineDocument>;
  let flights: Model<FlightDocument>;
  let bookings: Model<FlightBookingDocument>;
  let counter = 0;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    airlines = t.app.get(getModelToken(Airline.name));
    flights = t.app.get(getModelToken(Flight.name));
    bookings = t.app.get(getModelToken(FlightBooking.name));
  });

  afterAll(async () => {
    await t.close();
  });

  it('accepts passenger details, recalculates baggage once, and hides documentNumber', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({
        bookingId: hold.body.id,
        passengers: [
          {
            type: PassengerType.ADULT,
            fullName: 'Test Passenger',
            dateOfBirth: '1998-04-15',
            documentNumber: 'P1234567',
            extraBags: [{ weightKg: 20 }],
          },
        ],
      })
      .expect(200);

    expect(response.body).toMatchObject({
      status: BookingStatus.PENDING_PAYMENT,
      passengers: [{ type: PassengerType.ADULT, fullName: 'Test Passenger', extraBags: [{ weightKg: 20 }] }],
      pricing: { fareTotal: 200, baggageTotal: 20, total: 220, currency: 'EGP' },
    });
    expect(response.body.passengers[0]).not.toHaveProperty('documentNumber');
    expect((await bookings.findById(hold.body.id).lean())?.pricing).toMatchObject({
      fareTotal: 200,
      baggageTotal: 20,
      total: 220,
    });
  });

  it('replaces passenger details on a payable hold without changing the fare total (A-408)', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);
    const endpoint = '/api/flight-bookings';

    await t.http
      .post(endpoint)
      .set(...asUser(user))
      .send({ bookingId: hold.body.id, passengers: [{ ...adultPassenger(), extraBags: [{ weightKg: 20 }] }] })
      .expect(200);

    const replacement = await t.http
      .post(endpoint)
      .set(...asUser(user))
      .send({
        bookingId: hold.body.id,
        passengers: [{ ...adultPassenger(), fullName: 'Replacement Passenger', extraBags: [{ weightKg: 20 }] }],
      })
      .expect(200);

    expect(replacement.body.pricing.total).toBe(220);
    expect(replacement.body.passengers).toHaveLength(1);
    expect(replacement.body.passengers[0].fullName).toBe('Replacement Passenger');
    expect((await bookings.findById(hold.body.id).lean())?.passengers).toHaveLength(1);
  });

  it('rejects an empty passenger list at DTO validation', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: hold.body.id, passengers: [] })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');
  });

  it('rejects a missing bookingId at DTO validation', async () => {
    const user = makeUser();

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ passengers: [adultPassenger()] })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');
  });

  it('rejects a malformed bookingId at DTO validation', async () => {
    const user = makeUser();

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: 'not-a-mongo-id', passengers: [adultPassenger()] })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');
  });

  it('returns 404 for an unknown valid bookingId', async () => {
    const user = makeUser();

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: new Types.ObjectId().toString(), passengers: [adultPassenger()] })
      .expect(404);

    expect(response.body.code).toBe('FLIGHT_BOOKING_NOT_FOUND');
  });

  it('rejects a non-empty passenger count that differs from the hold', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: hold.body.id, passengers: [adultPassenger(), { ...adultPassenger(), fullName: 'Second Passenger' }] })
      .expect(400);

    expect(response.body.code).toBe('PASSENGER_COUNT_MISMATCH');
  });

  it('rejects passenger details for an expired hold', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);
    const originalSeatsAvailable = (await flights.findById(flight._id).lean())?.cabins[0].seatsTotal;
    await bookings.updateOne({ _id: hold.body.id }, { $set: { expiresAt: new Date(Date.now() - 1) } });

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: hold.body.id, passengers: [adultPassenger()] })
      .expect(409);

    expect(response.body.code).toBe('HOLD_EXPIRED');
    expect((await bookings.findById(hold.body.id).lean())?.status).toBe(BookingStatus.EXPIRED);
    expect((await flights.findById(flight._id).lean())?.cabins[0].seatsAvailable).toBe(originalSeatsAvailable);
  });

  it('rejects admins from adding passenger details', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(
        ...asUser({
          id: new Types.ObjectId().toString(),
          email: 'admin@travel.test',
          role: Role.ADMIN,
        }),
      )
      .send({ bookingId: hold.body.id, passengers: [adultPassenger()] })
      .expect(403);

    expect(response.body.code).toBe('ROLE_NOT_ALLOWED');
  });

  it('returns the standard 404 for another user', async () => {
    const owner = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(owner, flight);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(makeUser()))
      .send({ bookingId: hold.body.id, passengers: [adultPassenger()] })
      .expect(404);

    expect(response.body.code).toBe('FLIGHT_BOOKING_NOT_FOUND');
  });

  it('rejects empty or oversized names and document numbers', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({
        bookingId: hold.body.id,
        passengers: [
          {
            ...adultPassenger(),
            fullName: '',
            documentNumber: 'x'.repeat(31),
          },
        ],
      })
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');
  });

  it('rejects a future date of birth', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);

    const future = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({
        bookingId: hold.body.id,
        passengers: [{ ...adultPassenger(), dateOfBirth: '2099-01-01' }],
      })
      .expect(400);
    expect(future.body.code).toBe('DOB_IN_FUTURE');
  });

  it('rejects baggage heavier than the cabin limit', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);
    const tooHeavy = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({
        bookingId: hold.body.id,
        passengers: [{ ...adultPassenger(), extraBags: [{ weightKg: 24 }] }],
      })
      .expect(400);
    expect(tooHeavy.body.code).toBe('BAG_WEIGHT_EXCEEDED');
  });

  it('rejects more bags than the airline allows', async () => {
    const user = makeUser();
    const { flight } = await createFlight();
    const hold = await createHold(user, flight);
    const tooMany = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({
        bookingId: hold.body.id,
        passengers: [
          {
            ...adultPassenger(),
            extraBags: [{ weightKg: 20 }, { weightKg: 20 }, { weightKg: 20 }],
          },
        ],
      })
      .expect(400);
    expect(tooMany.body.code).toBe('TOO_MANY_BAGS');
  });

  it('rejects a bag that fits outbound but exceeds the return cabin limit (A-409)', async () => {
    const user = makeUser();
    const outbound = await createFlight(23);
    const inbound = await createFlight(15);
    await makeValidReturn(outbound.flight, inbound.flight);
    const hold = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(user))
      .send({
        tripType: TripType.ROUND_TRIP,
        segments: [
          { flightId: String(outbound.flight._id), cabinId: String(outbound.flight.cabins[0]._id) },
          { flightId: String(inbound.flight._id), cabinId: String(inbound.flight.cabins[0]._id) },
        ],
        passengerCounts: { adults: 1, children: 0, infants: 0 },
      })
      .expect(201);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: hold.body.id, passengers: [{ ...adultPassenger(), extraBags: [{ weightKg: 20 }] }] })
      .expect(400);

    expect(response.body.code).toBe('BAG_WEIGHT_EXCEEDED');
  });

  it('uses the outbound airline bag price on a two-airline round trip', async () => {
    const user = makeUser();
    const outbound = await createFlight(23, 20);
    const inbound = await createFlight(15, 50);
    await makeValidReturn(outbound.flight, inbound.flight);
    const hold = await t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(user))
      .send({
        tripType: TripType.ROUND_TRIP,
        segments: [
          { flightId: String(outbound.flight._id), cabinId: String(outbound.flight.cabins[0]._id) },
          { flightId: String(inbound.flight._id), cabinId: String(inbound.flight.cabins[0]._id) },
        ],
        passengerCounts: { adults: 1, children: 0, infants: 0 },
      })
      .expect(201);

    const response = await t.http
      .post('/api/flight-bookings')
      .set(...asUser(user))
      .send({ bookingId: hold.body.id, passengers: [{ ...adultPassenger(), extraBags: [{ weightKg: 10 }] }] })
      .expect(200);

    expect(response.body.pricing).toMatchObject({ baggageTotal: 20, total: 420 });
  });

  async function createHold(user: AuthUser, flight: FlightDocument) {
    return t.http
      .post('/api/flight-bookings/hold')
      .set(...asUser(user))
      .send({
        tripType: TripType.ONE_WAY,
        segments: [{ flightId: String(flight._id), cabinId: String(flight.cabins[0]._id) }],
        passengerCounts: { adults: 1, children: 0, infants: 0 },
      })
      .expect(201);
  }

  async function createFlight(maxBagKg = 23, extraBagPrice = 20) {
    const airline = await airlines.create({
      name: `Passenger Air ${counter}`,
      code: `P${String(counter++).padStart(2, '0')}`,
      baggagePolicy: { extraBagPrice, maxExtraBags: 2 },
      cancellationPolicy: { tiers: [] },
      isActive: true,
    });
    const flight = await flights.create({
      airlineId: airline._id,
      flightNumber: `PD${String(counter++).padStart(5, '0')}`,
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
          seatsTotal: 2,
          seatsAvailable: 2,
          seatsHeld: 0,
          seatsBooked: 0,
          price: 200,
          freeBags: 1,
          maxBagKg,
        },
      ],
    });
    return { airline, flight };
  }

  async function makeValidReturn(outbound: FlightDocument, inbound: FlightDocument) {
    const now = Date.now();
    await flights.updateOne(
      { _id: outbound._id },
      {
        $set: {
          departureAirport: 'CAI',
          arrivalAirport: 'LHR',
          departureAt: new Date(now + 24 * 60 * 60_000),
          arrivalAt: new Date(now + 25 * 60 * 60_000),
        },
      },
    );
    await flights.updateOne(
      { _id: inbound._id },
      {
        $set: {
          departureAirport: 'LHR',
          arrivalAirport: 'CAI',
          departureAt: new Date(now + 26 * 60 * 60_000),
          arrivalAt: new Date(now + 27 * 60 * 60_000),
        },
      },
    );
  }
});

function makeUser(): AuthUser {
  return { id: new Types.ObjectId().toString(), email: 'passenger@travel.test', role: Role.USER };
}

function adultPassenger() {
  return {
    type: PassengerType.ADULT,
    fullName: 'Test Passenger',
    dateOfBirth: '1998-04-15',
    documentNumber: 'P1234567',
    extraBags: [],
  };
}
