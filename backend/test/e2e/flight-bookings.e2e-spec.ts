import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, CabinClass, PassengerType, Role, TripType } from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';
import { FlightBooking, FlightBookingDocument } from '../../src/flight-bookings/schemas/flight-booking.schema';

describe('Flight bookings read endpoints (FLT-21, FLT-25)', () => {
  let t: TestApp;
  let bookings: Model<FlightBookingDocument>;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@travel.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@travel.test', role: Role.USER };

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    bookings = t.app.get(getModelToken(FlightBooking.name));
    const now = Date.now();
    await bookings.create([
      booking(
        alice.id,
        BookingStatus.CONFIRMED,
        new Date(now + 86_400_000),
        new Date(now + 172_800_000),
        'FB-UPCOMING',
      ),
      booking(alice.id, BookingStatus.COMPLETED, new Date(now - 172_800_000), new Date(now - 86_400_000), 'FB-PAST'),
      booking(
        alice.id,
        BookingStatus.CANCELLED,
        new Date(now + 259_200_000),
        new Date(now + 345_600_000),
        'FB-CANCELLED',
      ),
      booking(alice.id, BookingStatus.EXPIRED, new Date(now + 432_000_000), new Date(now + 518_400_000)),
      booking(bob.id, BookingStatus.CONFIRMED, new Date(now + 86_400_000), new Date(now + 172_800_000), 'FB-BOB'),
    ]);
  });

  afterAll(async () => {
    await t.close();
  });

  it('requires authentication', async () => {
    await t.http.get('/api/flight-bookings').expect(401);
    await t.http.get(`/api/flight-bookings/${new Types.ObjectId()}`).expect(401);
  });

  it('lists only the owner bookings and groups them with global pagination', async () => {
    const response = await t.http
      .get('/api/flight-bookings?limit=2')
      .set(...asUser(alice))
      .expect(200);
    expect(response.body).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items.map((item: { group: string }) => item.group)).toEqual(['CANCELLED', 'UPCOMING']);
    expect(response.body.items[0]).not.toHaveProperty('passengers');
  });

  it('exposes expired bookings only through the explicit expired filter', async () => {
    const defaultList = await t.http
      .get('/api/flight-bookings')
      .set(...asUser(alice))
      .expect(200);
    expect(defaultList.body.items.some((item: { status: string }) => item.status === BookingStatus.EXPIRED)).toBe(
      false,
    );

    const expired = await t.http
      .get('/api/flight-bookings?status=EXPIRED')
      .set(...asUser(alice))
      .expect(200);
    expect(expired.body).toMatchObject({ total: 1, totalPages: 1 });
    expect(expired.body.items[0].group).toBe('EXPIRED');
  });

  it('rejects unsupported booking status filters', async () => {
    const response = await t.http
      .get('/api/flight-bookings?status=CONFIRMED')
      .set(...asUser(alice))
      .expect(400);

    expect(response.body.code).toBe('VALIDATION_FAILED');
  });

  it('returns the owner summary without passenger document numbers', async () => {
    const ownerBooking = await bookings.findOne({ reference: 'FB-UPCOMING' }).lean();
    expect(ownerBooking).not.toBeNull();
    const response = await t.http
      .get(`/api/flight-bookings/${ownerBooking!._id.toString()}`)
      .set(...asUser(alice))
      .expect(200);

    expect(response.body).toMatchObject({
      reference: 'FB-UPCOMING',
      status: BookingStatus.CONFIRMED,
      group: 'UPCOMING',
      passengers: [{ fullName: 'Test Passenger' }],
    });
    expect(response.body.passengers[0]).not.toHaveProperty('documentNumber');
    expect(response.body.pricing.currency).toBe('USD');
  });

  it('does not disclose another owner booking and rejects malformed ids', async () => {
    const otherBooking = await bookings.findOne({ reference: 'FB-BOB' }).lean();
    expect(otherBooking).not.toBeNull();
    const missing = await t.http
      .get(`/api/flight-bookings/${otherBooking!._id.toString()}`)
      .set(...asUser(alice))
      .expect(404);
    expect(missing.body.code).toBe('FLIGHT_BOOKING_NOT_FOUND');

    const invalid = await t.http
      .get('/api/flight-bookings/not-an-id')
      .set(...asUser(alice))
      .expect(400);
    expect(invalid.body.code).toBe('VALIDATION_FAILED');
  });

  it('documents both routes in Swagger', async () => {
    const response = await t.http.get('/api/docs-json').expect(200);
    expect(response.body.paths['/api/flight-bookings'].get.summary).toBe('FLT-25: List my flight bookings');
    expect(response.body.paths['/api/flight-bookings/{id}'].get.summary).toBe('FLT-21: Get my flight booking summary');
    expect(response.body.paths['/api/flight-bookings'].get.security).toEqual([{ cookie: [] }]);

    for (const schemaName of ['FlightBookingSegmentSummaryDto', 'FlightBookingHoldSegmentResponseDto']) {
      const schema = response.body.components.schemas[schemaName];
      expect(schema.properties.departureLocalTime).toMatchObject({ type: 'string', nullable: true });
      expect(schema.properties.arrivalLocalTime).toMatchObject({ type: 'string', nullable: true });
    }
  });
});

function booking(
  userId: string,
  status: BookingStatus,
  departureAt: Date,
  arrivalAt: Date,
  reference?: string,
): Record<string, unknown> {
  return {
    userId: new Types.ObjectId(userId),
    status,
    tripType: TripType.ONE_WAY,
    segments: [
      {
        direction: 'OUTBOUND',
        flightId: new Types.ObjectId(),
        cabinId: new Types.ObjectId(),
        cabinClass: CabinClass.ECONOMY,
        airlineId: new Types.ObjectId(),
        flightNumber: 'SPX101',
        departureAirport: 'CAI',
        arrivalAirport: 'LHR',
        departureAt,
        arrivalAt,
        unitFare: 200,
        freeBags: 1,
        maxBagKg: 23,
      },
    ],
    passengerCounts: { adults: 1, children: 0, infants: 0 },
    seatCount: 1,
    passengers: [
      {
        type: PassengerType.ADULT,
        fullName: 'Test Passenger',
        dateOfBirth: new Date('1998-04-15T00:00:00.000Z'),
        documentNumber: 'P1234567',
        extraBags: [],
      },
    ],
    pricing: { fareTotal: 200, baggageTotal: 0, total: 200, currency: 'USD' },
    policySnapshot: { cancellationTiers: [] },
    expiresAt: new Date(Date.now() + 600_000),
    reference,
    firstDepartureAt: departureAt,
    lastArrivalAt: arrivalAt,
  };
}
