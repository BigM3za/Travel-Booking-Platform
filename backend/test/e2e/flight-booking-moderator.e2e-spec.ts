import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, CabinClass, FlightStatus, PassengerType, ProviderType, Role, TripType } from '../../src/common/enums';
import { FlightBooking } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { Airline, AirlineDocument } from '../../src/flights/schemas/airline.schema';
import { Flight, FlightDocument } from '../../src/flights/schemas/flight.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Flight booking moderator views (FLT-29)', () => {
  let t: TestApp;
  let airlines: Model<AirlineDocument>;
  let flights: Model<FlightDocument>;
  let airline: AirlineDocument;
  let flight: FlightDocument;
  let moderator: AuthUser;
  let otherModerator: AuthUser;
  let user: AuthUser;
  let admin: AuthUser;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    airlines = t.app.get(getModelToken(Airline.name));
    flights = t.app.get(getModelToken(Flight.name));
    await t.app.get(getModelToken(FlightBooking.name)).syncIndexes();
  });

  beforeEach(async () => {
    await t.connection.collection('flight_bookings').deleteMany({});
    await flights.deleteMany({});
    await airlines.deleteMany({});

    airline = await airlines.create({ name: 'Moderator Air', code: 'MA' });
    flight = await flights.create({
      airlineId: airline._id,
      flightNumber: `MA${Date.now() % 100000}`,
      departureAirport: 'CAI',
      arrivalAirport: 'JFK',
      departureAt: new Date('2030-07-01T12:00:00.000Z'),
      arrivalAt: new Date('2030-07-01T20:00:00.000Z'),
      departureLocalDate: '2030-07-01',
      status: FlightStatus.SCHEDULED,
      cabins: [
        {
          cabinClass: CabinClass.ECONOMY,
          seatsTotal: 10,
          seatsAvailable: 7,
          seatsHeld: 0,
          seatsBooked: 3,
          price: 200,
          freeBags: 1,
          maxBagKg: 23,
        },
      ],
    });
    currentFlightId = flight._id;
    currentCabinId = flight.cabins[0]._id;
    currentAirlineId = airline._id;
    moderator = {
      id: new Types.ObjectId().toString(),
      email: 'assigned@travel.test',
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: airline._id.toString() },
    };
    otherModerator = {
      id: new Types.ObjectId().toString(),
      email: 'other@travel.test',
      role: Role.AIRLINE_MODERATOR,
      moderatorAssignment: { providerType: ProviderType.AIRLINE, providerId: new Types.ObjectId().toString() },
    };
    user = { id: new Types.ObjectId().toString(), email: 'user@travel.test', role: Role.USER };
    admin = { id: new Types.ObjectId().toString(), email: 'admin@travel.test', role: Role.ADMIN };

    await t.connection.collection('flight_bookings').insertMany([
      booking(BookingStatus.CONFIRMED, 'FB-CONF', 'Normal Passenger'),
      booking(BookingStatus.COMPLETED, 'FB-COMP', '=Formula, Passenger\nSecond line'),
      booking(BookingStatus.CANCELLED, 'FB-CANC', 'Cancelled Passenger'),
      booking(BookingStatus.PENDING_PAYMENT, 'FB-PEND', 'Pending Passenger'),
    ]);
  });

  afterAll(async () => {
    await t.close();
  });

  it('allows the assigned moderator, includes Completed, and paginates', async () => {
    const response = await t.http
      .get(`/api/flights/${flight._id}/bookings?page=1&limit=2`)
      .set(...asUser(moderator));
    expect(response.status).toBe(200);

    expect(response.body).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      seatsRemaining: [{ cabinClass: CabinClass.ECONOMY, seatsRemaining: 7 }],
    });
    expect(response.body.items.map((item: { status: string }) => item.status)).not.toContain(BookingStatus.PENDING_PAYMENT);
  });

  it.each(['otherModerator', 'user', 'admin'])('rejects unauthorized role or assignment with 403', async (actorName) => {
    const actor = { otherModerator, user, admin }[actorName as 'otherModerator' | 'user' | 'admin'];
    const listResponse = await t.http.get(`/api/flights/${flight._id}/bookings`).set(...asUser(actor)).expect(403);
    const exportResponse = await t.http
      .get(`/api/flights/${flight._id}/passengers/export`)
      .set(...asUser(actor))
      .expect(403);
    const expectedCode = actorName === 'otherModerator' ? 'PROVIDER_NOT_ASSIGNED' : 'ROLE_NOT_ALLOWED';
    expect(listResponse.body.code).toBe(expectedCode);
    expect(exportResponse.body.code).toBe(expectedCode);
  });

  it('returns 404 for an unknown flight and 400 for malformed ids', async () => {
    await t.http.get(`/api/flights/${new Types.ObjectId()}/bookings`).set(...asUser(moderator)).expect(404);
    await t.http.get('/api/flights/not-an-id/bookings').set(...asUser(moderator)).expect(400);
    await t.http.get('/api/flights/not-an-id/passengers/export').set(...asUser(moderator)).expect(400);
  });

  it('exports CSV with escaping, formula protection, headers and no document numbers', async () => {
    const response = await t.http
      .get(`/api/flights/${flight._id}/passengers/export`)
      .set(...asUser(moderator))
      .expect(200);

    expect(response.headers['content-type']).toContain('text/csv');
    expect(response.headers['content-disposition']).toContain(`flight-${flight._id}-passengers.csv`);
    expect(response.text).toContain('reference,passengerName,cabin,seats,status');
    expect(response.text).toContain(`"'=Formula, Passenger\nSecond line"`);
    expect(response.text).not.toContain('P1234567');
    expect(response.text).toContain('COMPLETED');
    expect(response.text).not.toContain('PENDING_PAYMENT');
  });

  it('documents the CSV export response in Swagger', async () => {
    const response = await t.http.get('/api/docs-json').expect(200);
    const operation = response.body.paths['/api/flights/{id}/passengers/export'].get;
    expect(operation.responses['200'].content['text/csv'].schema).toEqual({ type: 'string' });
  });
});

function booking(status: BookingStatus, reference: string, fullName: string) {
  const flightId = currentFlightId;
  const cabinId = currentCabinId;
  return {
    _id: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    status,
    tripType: TripType.ONE_WAY,
    segments: [
      {
        direction: 'OUTBOUND',
        flightId,
        cabinId,
        cabinClass: CabinClass.ECONOMY,
        airlineId: currentAirlineId,
        flightNumber: 'MA-TEST',
        departureAirport: 'CAI',
        arrivalAirport: 'JFK',
        departureAt: new Date('2030-07-01T12:00:00.000Z'),
        arrivalAt: new Date('2030-07-01T20:00:00.000Z'),
        unitFare: 200,
        freeBags: 1,
        maxBagKg: 23,
      },
    ],
    passengerCounts: { adults: 1, children: 0, infants: 0 },
    seatCount: 1,
    passengers: [
      {
        _id: new Types.ObjectId(),
        type: PassengerType.ADULT,
        fullName,
        dateOfBirth: new Date('1990-01-01T00:00:00.000Z'),
        documentNumber: 'P1234567',
        extraBags: [],
      },
    ],
    pricing: { fareTotal: 200, baggageTotal: 0, total: 200, currency: 'EGP' },
    policySnapshot: { cancellationTiers: [], baggagePolicy: { extraBagPrice: 0, maxExtraBags: 0 } },
    expiresAt: new Date('2030-01-01T00:00:00.000Z'),
    reference,
    firstDepartureAt: new Date('2030-07-01T12:00:00.000Z'),
    lastArrivalAt: new Date('2030-07-01T20:00:00.000Z'),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

let currentFlightId: Types.ObjectId;
let currentCabinId: Types.ObjectId;
let currentAirlineId: Types.ObjectId;
