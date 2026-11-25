import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  BookingStatus,
  BookingType,
  CancelledBy,
  CabinClass,
  ExpiryReason,
  FlightStatus,
  PassengerType,
  PaymentStatus,
  RefundStatus,
  Role,
  TripType,
} from '../../src/common/enums';
import { asUser, createTestApp, TestApp } from '../utils/test-app';
import { Flight, FlightDocument } from '../../src/flights/schemas/flight.schema';
import {
  FlightBooking,
  FlightBookingDocument,
  SegmentDirection,
} from '../../src/flight-bookings/schemas/flight-booking.schema';
import { Payment } from '../../src/payments/schemas/payment.schema';
import { Refund } from '../../src/payments/schemas/refund.schema';
import { AuthUser } from '../../src/common/auth/auth-user';
import {
  FlightBookingsService,
  ProviderFlightCancellationEffects,
} from '../../src/flight-bookings/flight-bookings.service';

describe('Flight booking actions (FLT-23, FLT-26)', () => {
  let t: TestApp;
  let bookings: Model<FlightBookingDocument>;
  let flights: Model<FlightDocument>;
  let payments: Model<Payment>;
  let refunds: Model<Refund>;
  const alice: AuthUser = { id: new Types.ObjectId().toString(), email: 'alice@travel.test', role: Role.USER };
  const bob: AuthUser = { id: new Types.ObjectId().toString(), email: 'bob@travel.test', role: Role.USER };
  const moderator: AuthUser = {
    id: new Types.ObjectId().toString(),
    email: 'moderator@travel.test',
    role: Role.AIRLINE_MODERATOR,
  };
  const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@travel.test', role: Role.ADMIN };

  beforeAll(async () => {
    t = await createTestApp({ fakeAuth: true });
    bookings = t.app.get(getModelToken(FlightBooking.name));
    flights = t.app.get(getModelToken(Flight.name));
    payments = t.app.get(getModelToken(Payment.name));
    refunds = t.app.get(getModelToken(Refund.name));
  });

  afterAll(async () => {
    await t.close();
  });

  it('downloads a PDF ticket only for the owner of a confirmed booking', async () => {
    const ownerBooking = await createBooking(alice.id, BookingStatus.CONFIRMED);
    const response = await t.http
      .get(`/api/flight-bookings/${ownerBooking.booking._id}/e-ticket`)
      .set(...asUser(alice))
      .buffer(true)
      .parse(binaryParser)
      .expect(200)
      .expect('Content-Type', /application\/pdf/);

    expect(response.headers['content-disposition']).toContain(`flight-${ownerBooking.booking.reference}.pdf`);
    const pdf = (response.body as Buffer).toString('latin1');
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    expect(pdf).toContain(`Booking reference: ${ownerBooking.booking.reference}`);
    expect(pdf).toContain('Test Passenger');
    expect(pdf).not.toContain('P1234567');

    await t.http
      .get(`/api/flight-bookings/${ownerBooking.booking._id}/e-ticket`)
      .set(...asUser(bob))
      .expect(404);
  });

  it('does not issue an e-ticket while payment is pending', async () => {
    const pending = await createBooking(alice.id, BookingStatus.PENDING_PAYMENT);
    const response = await t.http
      .get(`/api/flight-bookings/${pending.booking._id}/e-ticket`)
      .set(...asUser(alice))
      .expect(409);

    expect(response.body.code).toBe('ETICKET_NOT_AVAILABLE');
  });

  it('returns persisted payment and refund status only on the owner booking detail', async () => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED, 20);
    const payment = await payments.create({
      bookingType: BookingType.FLIGHT,
      bookingId: confirmed.booking._id,
      userId: new Types.ObjectId(alice.id),
      amount: 200,
      currency: 'USD',
      stripePaymentIntentId: `pi_test_${new Types.ObjectId().toString()}`,
      activeAttempt: false,
      status: PaymentStatus.SUCCEEDED,
      attempt: 1,
      succeededAt: new Date(),
    });

    const paid = await t.http
      .get(`/api/flight-bookings/${confirmed.booking._id}`)
      .set(...asUser(alice))
      .expect(200);
    expect(paid.body.payment).toMatchObject({ id: payment._id.toString(), status: 'SUCCEEDED', amount: 200, currency: 'USD' });
    expect(paid.body.refund).toBeNull();
    expect(paid.body.payment).not.toHaveProperty('stripePaymentIntentId');
    expect(paid.body.payment).not.toHaveProperty('clientSecret');

    const refund = await refunds.create({
      paymentId: payment._id,
      bookingType: BookingType.FLIGHT,
      bookingId: confirmed.booking._id,
      userId: new Types.ObjectId(alice.id),
      amount: 100,
      currency: 'USD',
      refundPercent: 50,
      cancelledBy: CancelledBy.USER,
      status: RefundStatus.PENDING,
    });
    const refunded = await t.http
      .get(`/api/flight-bookings/${confirmed.booking._id}`)
      .set(...asUser(alice))
      .expect(200);
    expect(refunded.body.refund).toMatchObject({
      id: refund._id.toString(), status: 'PENDING', amount: 100, refundPercent: 50,
    });
    await t.http.get(`/api/flight-bookings/${confirmed.booking._id}`).set(...asUser(bob)).expect(404);
  });

  it('previews the refund, then confirms cancellation and releases every booked seat', async () => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED, 20);
    await payments.create({
      bookingType: BookingType.FLIGHT,
      bookingId: confirmed.booking._id,
      userId: new Types.ObjectId(alice.id),
      amount: 200,
      currency: 'USD',
      stripePaymentIntentId: `pi_test_${new Types.ObjectId().toString()}`,
      activeAttempt: false,
      status: PaymentStatus.SUCCEEDED,
      attempt: 1,
    });

    const preview = await t.http
      .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
      .set(...asUser(alice))
      .send({ confirm: false })
      .expect(200);
    expect(preview.body).toMatchObject({
      status: BookingStatus.CONFIRMED,
      confirmationRequired: true,
      refundPercent: 50,
      refundAmount: 100,
      currency: 'USD',
    });
    expect((await bookings.findById(confirmed.booking._id).lean())?.status).toBe(BookingStatus.CONFIRMED);

    const changedQuote = await t.http
      .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
      .set(...asUser(alice))
      .send({ confirm: true, expectedRefundPercent: 50, expectedRefundAmount: 90 })
      .expect(409);
    expect(changedQuote.body.code).toBe('REFUND_QUOTE_CHANGED');
    expect((await bookings.findById(confirmed.booking._id).lean())?.status).toBe(BookingStatus.CONFIRMED);

    const cancelled = await t.http
      .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
      .set(...asUser(alice))
      .send({ confirm: true, expectedRefundPercent: 50, expectedRefundAmount: 100 })
      .expect(200);
    expect(cancelled.body).toMatchObject({
      status: BookingStatus.CANCELLED,
      confirmationRequired: false,
      refundPercent: 50,
      refundAmount: 100,
    });
    expect(cancelled.body.refundId).toBeTruthy();

    const saved = await bookings.findById(confirmed.booking._id).lean();
    expect(saved?.cancellation).toMatchObject({ refundPercent: 50, refundAmount: 100 });
    expect(saved?.cancellation?.refundId?.toString()).toBe(cancelled.body.refundId);
    const flight = await flights.findById(confirmed.flight._id).lean();
    expect(flight?.cabins[0]).toMatchObject({ seatsAvailable: 1, seatsBooked: 0, seatsHeld: 0, seatsTotal: 1 });
  });

  it('returns 404 when another user tries to cancel a booking', async () => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED);

    await t.http
      .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
      .set(...asUser(bob))
      .send({ confirm: false })
      .expect(404);
  });

  it.each([moderator, admin])('returns 403 when a non-customer role tries to cancel a booking (%s)', async (actor) => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED);

    await t.http
      .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
      .set(...asUser(actor))
      .send({ confirm: false })
      .expect(403);
  });

  it('returns 400 when confirmation omits the quoted refund amounts', async () => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED);

    await t.http
      .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
      .set(...asUser(alice))
      .send({ confirm: true })
      .expect(400);
  });

  it('allows only one of two parallel confirmed cancellations and creates one refund', async () => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED, 20);
    await payments.create({
      bookingType: BookingType.FLIGHT,
      bookingId: confirmed.booking._id,
      userId: new Types.ObjectId(alice.id),
      amount: 200,
      currency: 'USD',
      stripePaymentIntentId: `pi_test_${new Types.ObjectId().toString()}`,
      activeAttempt: false,
      status: PaymentStatus.SUCCEEDED,
      attempt: 1,
    });

    const [first, second] = await Promise.all([
      t.http
        .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
        .set(...asUser(alice))
        .send({ confirm: true, expectedRefundPercent: 50, expectedRefundAmount: 100 }),
      t.http
        .post(`/api/flight-bookings/${confirmed.booking._id}/cancel`)
        .set(...asUser(alice))
        .send({ confirm: true, expectedRefundPercent: 50, expectedRefundAmount: 100 }),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(await refunds.countDocuments({ bookingId: confirmed.booking._id })).toBe(1);
    expect((await bookings.findById(confirmed.booking._id).lean())?.status).toBe(BookingStatus.CANCELLED);
  });

  it('rejects cancellation after the outbound departure', async () => {
    const departed = await createBooking(alice.id, BookingStatus.CONFIRMED, -1);
    const response = await t.http
      .post(`/api/flight-bookings/${departed.booking._id}/cancel`)
      .set(...asUser(alice))
      .send({ confirm: false })
      .expect(409);

    expect(response.body.code).toBe('CANCELLATION_AFTER_DEPARTURE');
  });

  it('expires pending holds and releases held seats when Member 3 cancels a flight', async () => {
    const pending = await createBooking(alice.id, BookingStatus.PENDING_PAYMENT);
    const service = t.app.get(FlightBookingsService);
    const session = await bookings.db.startSession();
    let effects: ProviderFlightCancellationEffects | undefined;
    try {
      await session.withTransaction(async () => {
        effects = await service.cancelBookingsForFlight(pending.flight._id.toString(), session);
      });
    } finally {
      await session.endSession();
    }

    expect(effects).toMatchObject({
      expiredBookingIds: [pending.booking._id.toString()],
      cancelledBookingIds: [],
      passengerUserIds: [alice.id],
      refundIds: [],
    });
    expect((await bookings.findById(pending.booking._id).lean())?.expiryReason).toBe(ExpiryReason.FLIGHT_CANCELLED);
    const flight = await flights.findById(pending.flight._id).lean();
    expect(flight?.cabins[0]).toMatchObject({
      seatsAvailable: 1,
      seatsHeld: 0,
      seatsBooked: 0,
      seatsTotal: 1,
    });
  });

  it('cancels confirmed bookings with a full provider refund and returns follow-up work to Member 3', async () => {
    const confirmed = await createBooking(alice.id, BookingStatus.CONFIRMED);
    await payments.create({
      bookingType: BookingType.FLIGHT,
      bookingId: confirmed.booking._id,
      userId: new Types.ObjectId(alice.id),
      amount: 200,
      currency: 'USD',
      stripePaymentIntentId: `pi_test_${new Types.ObjectId().toString()}`,
      activeAttempt: false,
      status: PaymentStatus.SUCCEEDED,
      attempt: 1,
    });
    const service = t.app.get(FlightBookingsService);
    const session = await bookings.db.startSession();
    let effects: ProviderFlightCancellationEffects | undefined;
    try {
      await session.withTransaction(async () => {
        effects = await service.cancelBookingsForFlight(confirmed.flight._id.toString(), session);
      });
    } finally {
      await session.endSession();
    }
    await service.processProviderCancellationRefunds(effects?.refundIds ?? []);

    const cancelled = await bookings.findById(confirmed.booking._id).lean();
    expect(cancelled).toMatchObject({
      status: BookingStatus.CANCELLED,
      cancellation: { cancelledBy: CancelledBy.PROVIDER, refundPercent: 100, refundAmount: 200 },
    });
    expect(effects).toMatchObject({
      expiredBookingIds: [],
      cancelledBookingIds: [confirmed.booking._id.toString()],
      passengerUserIds: [alice.id],
    });
    expect(effects?.refundIds).toHaveLength(1);
    expect(cancelled?.cancellation?.refundId?.toString()).toBe(effects?.refundIds[0]);
    expect(await refunds.findById(effects?.refundIds[0]).lean()).toMatchObject({
      cancelledBy: CancelledBy.PROVIDER,
      refundPercent: 100,
      amount: 200,
      status: RefundStatus.FAILED,
    });
    const flight = await flights.findById(confirmed.flight._id).lean();
    expect(flight?.cabins[0]).toMatchObject({
      seatsAvailable: 1,
      seatsBooked: 0,
      seatsHeld: 0,
      seatsTotal: 1,
    });
  });

  it('documents the ticket and cancellation endpoints in Swagger', async () => {
    const response = await t.http.get('/api/docs-json').expect(200);
    expect(response.body.paths['/api/flight-bookings/{id}/e-ticket'].get.summary).toBe(
      'FLT-23: Download my flight e-ticket',
    );
    expect(response.body.paths['/api/flight-bookings/{id}/cancel'].post.summary).toBe(
      'FLT-26: Preview or confirm my flight booking cancellation',
    );
  });

  async function createBooking(userId: string, status: BookingStatus, daysFromNow = 20) {
    const now = new Date();
    const departureAt = new Date(now.getTime() + daysFromNow * 86_400_000);
    const arrivalAt = new Date(departureAt.getTime() + 3_600_000);
    const airlineId = new Types.ObjectId();
    const cabinId = new Types.ObjectId();
    const flight = (await flights.create({
      airlineId,
      flightNumber: `FX${new Types.ObjectId().toString().slice(-5).toUpperCase()}`,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureAt,
      arrivalAt,
      departureLocalDate: departureAt.toISOString().slice(0, 10),
      status: FlightStatus.SCHEDULED,
      cabins: [
        {
          _id: cabinId,
          cabinClass: CabinClass.ECONOMY,
          seatsTotal: 1,
          seatsAvailable: 0,
          seatsHeld: status === BookingStatus.PENDING_PAYMENT ? 1 : 0,
          seatsBooked: status === BookingStatus.PENDING_PAYMENT ? 0 : 1,
          price: 200,
          freeBags: 1,
          maxBagKg: 23,
        },
      ],
    })) as FlightDocument & { _id: Types.ObjectId; flightNumber: string };
    const booking = (await bookings.create({
      userId: new Types.ObjectId(userId),
      status,
      tripType: TripType.ONE_WAY,
      segments: [
        {
          direction: SegmentDirection.OUTBOUND,
          flightId: flight._id,
          cabinId,
          cabinClass: CabinClass.ECONOMY,
          airlineId,
          flightNumber: flight.flightNumber,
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
          dateOfBirth: new Date('1998-04-15'),
          documentNumber: 'P1234567',
          extraBags: [],
        },
      ],
      pricing: { fareTotal: 200, baggageTotal: 0, total: 200, currency: 'USD' },
      policySnapshot: { cancellationTiers: [{ daysBefore: 10, refundPercent: 50 }] },
      expiresAt: new Date(now.getTime() + 600_000),
      reference: `FB-${new Types.ObjectId().toString().slice(-6).toUpperCase()}`,
      firstDepartureAt: departureAt,
      lastArrivalAt: arrivalAt,
      ...(status === BookingStatus.CONFIRMED ? { confirmedAt: now } : {}),
    })) as FlightBookingDocument & { _id: Types.ObjectId; reference: string };
    return { booking, flight };
  }
});

function binaryParser(response: any, callback: (error: Error | null, body?: Buffer) => void) {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  response.on('end', () => callback(null, Buffer.concat(chunks)));
  response.on('error', (error: Error) => callback(error));
}
