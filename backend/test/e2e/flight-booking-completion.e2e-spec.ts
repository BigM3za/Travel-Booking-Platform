import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, CabinClass, FlightStatus, PassengerType, Role, TripType } from '../../src/common/enums';
import { FlightBookingsService } from '../../src/flight-bookings/flight-bookings.service';
import {
  FlightBooking,
  FlightBookingDocument,
  SegmentDirection,
} from '../../src/flight-bookings/schemas/flight-booking.schema';
import { Flight, FlightDocument } from '../../src/flights/schemas/flight.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

describe('Flight booking completion (GEN-11)', () => {
  let t: TestApp;
  let bookings: Model<FlightBookingDocument>;
  let flights: Model<FlightDocument>;
  let flightBookings: FlightBookingsService;

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    bookings = t.app.get(getModelToken(FlightBooking.name));
    flights = t.app.get(getModelToken(Flight.name));
    flightBookings = t.app.get(FlightBookingsService);
    currentBookings = bookings;
    currentFlights = flights;
  });

  beforeEach(async () => {
    await bookings.deleteMany({});
    await flights.deleteMany({});
  });

  afterAll(async () => {
    await t.close();
  });

  it('completes a past confirmed booking, sets completedAt, and preserves seat counters', async () => {
    const user = makeUser();
    const flight = await createFlight();
    const booking = await createBooking(user.id, BookingStatus.CONFIRMED, [
      segment(flight, new Date(Date.now() - 3_600_000), new Date(Date.now() - 1_800_000)),
    ]);
    const before = (await flights.findById(flight._id).lean())!.cabins[0];

    await expect(flightBookings.completeFinishedBookings(new Date())).resolves.toBe(1);

    const completed = await bookings.findById(booking._id).lean();
    const after = (await flights.findById(flight._id).lean())!.cabins[0];
    expect(completed).toMatchObject({ status: BookingStatus.COMPLETED });
    expect(completed?.completedAt).toBeInstanceOf(Date);
    expect(after).toMatchObject({
      seatsAvailable: before.seatsAvailable,
      seatsHeld: before.seatsHeld,
      seatsBooked: before.seatsBooked,
    });
  });

  it('keeps a future-arrival confirmed booking confirmed', async () => {
    const flight = await createFlight();
    const booking = await createBooking(makeUser().id, BookingStatus.CONFIRMED, [
      segment(flight, new Date(Date.now() + 3_600_000), new Date(Date.now() + 7_200_000)),
    ]);

    await expect(flightBookings.completeFinishedBookings(new Date())).resolves.toBe(0);
    await expect(bookings.findById(booking._id).lean()).resolves.toMatchObject({
      status: BookingStatus.CONFIRMED,
    });
  });

  it('does not change pending, cancelled, or expired bookings with past arrivals', async () => {
    const flight = await createFlight();
    const arrival = new Date(Date.now() - 1_800_000);
    const statuses = [BookingStatus.PENDING_PAYMENT, BookingStatus.CANCELLED, BookingStatus.EXPIRED];
    const created = await Promise.all(
      statuses.map((status) =>
        createBooking(makeUser().id, status, [segment(flight, new Date(arrival.getTime() - 1_800_000), arrival)]),
      ),
    );

    await expect(flightBookings.completeFinishedBookings(new Date())).resolves.toBe(0);
    const stored = await bookings.find({ _id: { $in: created.map(({ _id }) => _id) } }).lean();
    expect(stored.map(({ status }) => status).sort()).toEqual([...statuses].sort());
  });

  it('completes a booking only once when run twice', async () => {
    const flight = await createFlight();
    await createBooking(makeUser().id, BookingStatus.CONFIRMED, [
      segment(flight, new Date(Date.now() - 3_600_000), new Date(Date.now() - 1_800_000)),
    ]);

    await expect(flightBookings.completeFinishedBookings(new Date())).resolves.toBe(1);
    await expect(flightBookings.completeFinishedBookings(new Date())).resolves.toBe(0);
  });

  it('waits for the return arrival on a round trip', async () => {
    const outbound = await createFlight();
    const inbound = await createFlight();
    const booking = await createBooking(
      makeUser().id,
      BookingStatus.CONFIRMED,
      [
        segment(
          outbound,
          new Date(Date.now() - 7_200_000),
          new Date(Date.now() - 3_600_000),
          SegmentDirection.OUTBOUND,
        ),
        segment(inbound, new Date(Date.now() + 3_600_000), new Date(Date.now() + 7_200_000), SegmentDirection.RETURN),
      ],
      TripType.ROUND_TRIP,
    );

    await expect(flightBookings.completeFinishedBookings(new Date())).resolves.toBe(0);
    await expect(bookings.findById(booking._id).lean()).resolves.toMatchObject({
      status: BookingStatus.CONFIRMED,
    });
  });

  it('lists a completed booking in the PAST group', async () => {
    const user = makeUser();
    const flight = await createFlight();
    const booking = await createBooking(user.id, BookingStatus.CONFIRMED, [
      segment(flight, new Date(Date.now() - 3_600_000), new Date(Date.now() - 1_800_000)),
    ]);

    await flightBookings.completeFinishedBookings(new Date());
    const response = await t.http
      .get('/api/flight-bookings')
      .set(...asUser(user))
      .expect(200);

    expect(response.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: booking._id.toString(), group: 'PAST', status: 'COMPLETED' }),
      ]),
    );
  });
});

function makeUser(): AuthUser {
  return { id: new Types.ObjectId().toString(), email: `${new Types.ObjectId()}@travel.test`, role: Role.USER };
}

async function createFlight(): Promise<FlightDocument> {
  return currentFlights.create({
    airlineId: new Types.ObjectId(),
    flightNumber: `C${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    departureAirport: 'CAI',
    arrivalAirport: 'LHR',
    departureAt: new Date(Date.now() - 7_200_000),
    arrivalAt: new Date(Date.now() - 3_600_000),
    departureLocalDate: new Date().toISOString().slice(0, 10),
    status: FlightStatus.SCHEDULED,
    cabins: [
      {
        _id: new Types.ObjectId(),
        cabinClass: CabinClass.ECONOMY,
        seatsTotal: 5,
        seatsAvailable: 3,
        seatsHeld: 1,
        seatsBooked: 1,
        price: 200,
        freeBags: 1,
        maxBagKg: 23,
      },
    ],
  });
}

let currentFlights: Model<FlightDocument>;

function segment(flight: FlightDocument, departureAt: Date, arrivalAt: Date, direction = SegmentDirection.OUTBOUND) {
  const cabin = flight.cabins[0];
  return {
    direction,
    flightId: flight._id,
    cabinId: cabin._id,
    cabinClass: cabin.cabinClass,
    airlineId: flight.airlineId,
    flightNumber: flight.flightNumber,
    departureAirport: flight.departureAirport,
    arrivalAirport: flight.arrivalAirport,
    departureAt,
    arrivalAt,
    unitFare: cabin.price,
    freeBags: cabin.freeBags,
    maxBagKg: cabin.maxBagKg,
  };
}

async function createBooking(
  userId: string,
  status: BookingStatus,
  segments: ReturnType<typeof segment>[],
  tripType = TripType.ONE_WAY,
) {
  const firstDepartureAt = segments[0].departureAt;
  const lastArrivalAt = segments[segments.length - 1].arrivalAt;
  return currentBookings.create({
    userId: new Types.ObjectId(userId),
    status,
    tripType,
    segments,
    passengerCounts: { adults: 1, children: 0, infants: 0 },
    seatCount: 1,
    passengers: [
      {
        type: PassengerType.ADULT,
        fullName: 'Test Passenger',
        dateOfBirth: new Date('1990-01-01T00:00:00.000Z'),
        documentNumber: 'P1234567',
        extraBags: [],
      },
    ],
    pricing: { fareTotal: 200 * segments.length, baggageTotal: 0, total: 200 * segments.length, currency: 'USD' },
    policySnapshot: { cancellationTiers: [] },
    expiresAt: new Date(Date.now() + 600_000),
    firstDepartureAt,
    lastArrivalAt,
  });
}

let currentBookings: Model<FlightBookingDocument>;
