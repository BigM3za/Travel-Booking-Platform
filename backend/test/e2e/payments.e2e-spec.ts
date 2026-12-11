import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHmac } from 'node:crypto';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, BookingType, CabinClass, CancelledBy, PassengerType, PaymentStatus, RefundStatus, Role, RoomNightKind, TripType } from '../../src/common/enums';
import { addDays, dateOnlyToUtc, todayIn } from '../../src/common/time';
import { FlightBooking, FlightBookingDocument, SegmentDirection } from '../../src/flight-bookings/schemas/flight-booking.schema';
import { HotelBooking, HotelBookingDocument } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { Hotel, HotelDocument } from '../../src/hotels/schemas/hotel.schema';
import { Room, RoomDocument } from '../../src/hotels/schemas/room.schema';
import { RoomNight, RoomNightDocument } from '../../src/hotels/schemas/room-night.schema';
import { Notification, NotificationType } from '../../src/notifications/schemas/notification.schema';
import { City } from '../../src/reference-data/schemas/city.schema';
import { Payment, PaymentDocument } from '../../src/payments/schemas/payment.schema';
import { Refund, RefundDocument } from '../../src/payments/schemas/refund.schema';
import { PaymentsService } from '../../src/payments/payments.service';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

const WEBHOOK_SECRET = 'whsec_member6_e2e_test_secret';
const STRIPE_SECRET = 'sk_test_member6_e2e_fake_key';

describe('Member 6 policies, payments and refunds (PAY-01, PAY-02, PAY-03, PAY-04)', () => {
  let t: TestApp;
  let hotels: Model<HotelDocument>;
  let rooms: Model<RoomDocument>;
  let bookings: Model<HotelBookingDocument>;
  let flightBookings: Model<FlightBookingDocument>;
  let roomNights: Model<RoomNightDocument>;
  let payments: Model<PaymentDocument>;
  let refunds: Model<RefundDocument>;
  let notifications: Model<Notification>;
  let stripeFetch: jest.SpyInstance;
  let hotelCounter = 0;
  const originalStripeSecret = process.env.STRIPE_SECRET_KEY;
  const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const user: AuthUser = { id: new Types.ObjectId().toString(), email: 'pay-user@travel.test', role: Role.USER };
  const otherUser: AuthUser = { id: new Types.ObjectId().toString(), email: 'pay-other@travel.test', role: Role.USER };

  beforeAll(async () => {
    process.env.STRIPE_SECRET_KEY = STRIPE_SECRET;
    process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
    t = await createTestApp({ fakeAuth: true });
    hotels = t.app.get(getModelToken(Hotel.name));
    rooms = t.app.get(getModelToken(Room.name));
    bookings = t.app.get(getModelToken(HotelBooking.name));
    roomNights = t.app.get(getModelToken(RoomNight.name));
    payments = t.app.get(getModelToken(Payment.name));
    refunds = t.app.get(getModelToken(Refund.name));
    notifications = t.app.get(getModelToken(Notification.name));
    flightBookings = t.app.get(getModelToken(FlightBooking.name));
    await Promise.all([hotels.init(), rooms.init(), bookings.init(), flightBookings.init(), roomNights.init(), payments.init(), refunds.init()]);
  });

  afterAll(async () => {
    stripeFetch?.mockRestore();
    await t.close();
    restoreEnv('STRIPE_SECRET_KEY', originalStripeSecret);
    restoreEnv('STRIPE_WEBHOOK_SECRET', originalWebhookSecret);
  });

  beforeEach(async () => {
    stripeFetch = jest.spyOn(globalThis, 'fetch');
    await Promise.all([refunds.deleteMany({}), payments.deleteMany({}), roomNights.deleteMany({}), bookings.deleteMany({}), flightBookings.deleteMany({}), rooms.deleteMany({}), hotels.deleteMany({}), notifications.deleteMany({})]);
  });

  afterEach(() => { stripeFetch.mockRestore(); });

  it('restricts policy and payment endpoints to traveller accounts', async () => {
    const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@travel.test', role: Role.ADMIN };
    const bookingId = new Types.ObjectId().toString();

    await t.http.get(`/api/bookings/HOTEL/${bookingId}/policies`).set(...asUser(admin)).expect(403);
    await t.http.post('/api/payments').set(...asUser(admin)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(403);
  });

  it('rejects a second payment while an attempt is pending and permits retry only after failure', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_pending', status: 'requires_action', client_secret: 'pi_secret' }));

    const first = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(409);
    await t.http.post(`/api/payments/${first.body.id}/retry`).set(...asUser(user)).send({ paymentMethodId: 'pm_card_visa' }).expect(409);
    expect(stripeFetch).toHaveBeenCalledTimes(1);

    const failedBookingId = await createBooking();
    await acceptPolicies(failedBookingId);
    stripeFetch
      .mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_failed', status: 'requires_payment_method', last_payment_error: { message: 'Card declined' } }))
      .mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_retry', status: 'requires_action', client_secret: 'pi_retry_secret' }));
    const failed = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId: failedBookingId, paymentMethodId: 'pm_card_chargeDeclined' }).expect(201);
    expect(failed.body.status).toBe(PaymentStatus.FAILED);
    const retried = await t.http.post(`/api/payments/${failed.body.id}/retry`).set(...asUser(user)).send({ paymentMethodId: 'pm_card_visa' }).expect(201);
    expect(retried.body).toMatchObject({ status: PaymentStatus.PENDING, attempt: 2 });

    const unavailableBookingId = await createBooking();
    await acceptPolicies(unavailableBookingId);
    stripeFetch
      .mockRejectedValueOnce(new Error('simulated network outage'))
      .mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_recovered', status: 'requires_action', client_secret: 'pi_recovered_secret' }));
    const unavailable = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId: unavailableBookingId, paymentMethodId: 'pm_card_visa' }).expect(503);
    expect(unavailable.body.code).toBe('STRIPE_UNAVAILABLE');
    const failedAttempt = await payments.findOne({ bookingId: new Types.ObjectId(unavailableBookingId) }).lean();
    expect(failedAttempt).toMatchObject({ status: PaymentStatus.FAILED, activeAttempt: false, attempt: 1 });
    const recovered = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId: unavailableBookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    expect(recovered.body).toMatchObject({ id: failedAttempt!._id.toString(), status: PaymentStatus.PENDING, attempt: 1 });
  });

  it('refunds a second successful payment in full if another payment already confirmed the booking', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_primary', status: 'requires_action', client_secret: 'pi_secret' }));
    const primary = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    await sendWebhook(paymentSucceededEvent('evt_member6_primary', primary.body.stripePaymentIntentId, bookingId, 10000), signatureFor(paymentSucceededEvent('evt_member6_primary', primary.body.stripePaymentIntentId, bookingId, 10000))).expect(200);

    const duplicateIntent = await payments.create({ bookingType: BookingType.HOTEL, bookingId: new Types.ObjectId(bookingId), userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', stripePaymentIntentId: 'pi_member6_duplicate_charge', status: PaymentStatus.PENDING, activeAttempt: false, attempt: 2 });
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 're_member6_duplicate_charge', status: 'succeeded' }));
    const duplicateEvent = paymentSucceededEvent('evt_member6_duplicate_charge', 'pi_member6_duplicate_charge', bookingId, 10000);

    await sendWebhook(duplicateEvent, signatureFor(duplicateEvent)).expect(200);

    expect(await payments.findById(duplicateIntent._id).lean()).toMatchObject({ status: PaymentStatus.SUCCEEDED, activeAttempt: false });
    expect(await refunds.findOne({ paymentId: duplicateIntent._id }).lean()).toMatchObject({ status: RefundStatus.REFUNDED, amount: 100, refundPercent: 100 });

    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 're_member6_primary_cancel', status: 'succeeded' }));
    const { cancellation } = await previewAndConfirmHotelCancellation(bookingId);
    expect(await refunds.findById(cancellation.body.cancellation.refundId).lean()).toMatchObject({ paymentId: new Types.ObjectId(primary.body.id), status: RefundStatus.REFUNDED, amount: 100 });
  });

  it('rejects illegal payment and cancellation transitions', async () => {
    const pending = await createBooking();
    await t.http.post(`/api/hotel-bookings/${pending}/cancel`).set(...asUser(user)).send({ confirm: false }).expect(409);

    const confirmed = await createBooking();
    await bookings.updateOne({ _id: confirmed }, { $set: { status: BookingStatus.CONFIRMED } });
    await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId: confirmed, paymentMethodId: 'pm_card_visa' }).expect(409);

    const expired = await createBooking();
    await bookings.updateOne({ _id: expired }, { $set: { status: BookingStatus.EXPIRED, expiresAt: new Date(Date.now() - 1) } });
    await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId: expired, paymentMethodId: 'pm_card_visa' }).expect(409);
    expect(stripeFetch).not.toHaveBeenCalled();
  });

  it('uses local calendar dates for cancellation deadlines and refund tiers in Cairo and New York', async () => {
    for (const timezone of ['Africa/Cairo', 'America/New_York']) {
      const localToday = todayIn(timezone);
      const sameDayBooking = await createBooking({ timezone, checkIn: localToday });
      await bookings.updateOne({ _id: sameDayBooking }, { $set: { status: BookingStatus.CONFIRMED } });
      await t.http.post(`/api/hotel-bookings/${sameDayBooking}/cancel`).set(...asUser(user)).send({ confirm: false }).expect(409);

      const threeDaysBefore = addDays(localToday, 3);
      const tierBooking = await createBooking({
        timezone,
        checkIn: threeDaysBefore,
        cancellationTiers: [{ daysBefore: 0, refundPercent: 100 }, { daysBefore: 3, refundPercent: 25 }],
      });
      await bookings.updateOne({ _id: tierBooking }, { $set: { status: BookingStatus.CONFIRMED } });
      await payments.create({ bookingType: BookingType.HOTEL, bookingId: new Types.ObjectId(tierBooking), userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', stripePaymentIntentId: `pi_tier_${timezone.replace('/', '_')}`, status: PaymentStatus.SUCCEEDED, activeAttempt: false, attempt: 1 });
      stripeFetch.mockResolvedValueOnce(stripeResponse({ id: `re_tier_${timezone.replace('/', '_')}`, status: 'succeeded' }));
      const { cancellation: cancelled } = await previewAndConfirmHotelCancellation(tierBooking);
      expect(cancelled.body.cancellation).toMatchObject({ daysBefore: 3, refundPercent: 25 });
    }
  });

  it('previews a zero refund without requiring a payment, then confirms cancellation without creating a refund', async () => {
    const bookingId = await createBooking({ cancellationTiers: [{ daysBefore: 0, refundPercent: 0 }] });
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.CONFIRMED } });
    await roomNights.updateMany({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.HELD }, { $set: { kind: RoomNightKind.BOOKED } });

    const { preview, cancellation } = await previewAndConfirmHotelCancellation(bookingId);

    expect(preview.body).toMatchObject({ status: BookingStatus.CONFIRMED, confirmationRequired: true, currency: 'EGP', cancellation: { refundPercent: 0, refundAmount: 0 } });
    expect(cancellation.body).toMatchObject({ status: BookingStatus.CANCELLED, confirmationRequired: false, cancellation: { refundPercent: 0, refundAmount: 0 } });
    expect(await refunds.countDocuments({ bookingId: new Types.ObjectId(bookingId) })).toBe(0);
    expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.CANCELLED });
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(0);
    expect(stripeFetch).not.toHaveBeenCalled();
  });

  it('rejects a hotel cancellation confirmation when the quoted refund has changed', async () => {
    const bookingId = await createBooking();
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.CONFIRMED } });
    const preview = await t.http.post(`/api/hotel-bookings/${bookingId}/cancel`).set(...asUser(user)).send({ confirm: false }).expect(201);
    await bookings.updateOne({ _id: bookingId }, { $set: { total: 120 } });

    const staleConfirmation = await t.http.post(`/api/hotel-bookings/${bookingId}/cancel`).set(...asUser(user)).send({
      confirm: true,
      expectedRefundAmount: preview.body.cancellation.refundAmount,
      expectedRefundPercent: preview.body.cancellation.refundPercent,
    }).expect(409);

    expect(staleConfirmation.body.code).toBe('REFUND_QUOTE_CHANGED');
    expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.CONFIRMED });
    expect(await refunds.countDocuments({ bookingId: new Types.ObjectId(bookingId) })).toBe(0);
    expect(stripeFetch).not.toHaveBeenCalled();
  });

  it('returns and records flight policies and refuses invalid policy acceptance', async () => {
    const bookingId = await createFlightBooking({ accepted: false });
    const policies = await t.http.get(`/api/bookings/FLIGHT/${bookingId}/policies`).set(...asUser(user)).expect(200);
    expect(policies.body.policies).toMatchObject({
      cancellationTiers: [{ daysBefore: 0, refundPercent: 50 }],
      baggagePolicy: { extraBagPrice: 20, maxExtraBags: 1 },
    });
    const blockedPayment = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'FLIGHT', bookingId, paymentMethodId: 'pm_card_visa' }).expect(409);
    expect(blockedPayment.body.code).toBe('POLICIES_NOT_ACCEPTED');
    expect(stripeFetch).not.toHaveBeenCalled();

    await t.http.post(`/api/bookings/FLIGHT/${bookingId}/accept-policies`).set(...asUser(user)).send({ accepted: false }).expect(400);
    expect(await flightBookings.findById(bookingId).lean()).not.toHaveProperty('policyAcceptance');
    await t.http.post(`/api/bookings/FLIGHT/${bookingId}/accept-policies`).set(...asUser(user)).send({ accepted: true }).expect(200);
    expect(await flightBookings.findById(bookingId).lean()).toMatchObject({ policyAcceptance: { policySnapshot: policies.body.policies } });
  });

  it('charges a flight at its server-priced EGP total and rejects a non-EGP flight', async () => {
    const bookingId = await createFlightBooking();
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_flight_egp', status: 'requires_action', client_secret: 'pi_flight_secret' }));
    const payment = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'FLIGHT', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    expect(payment.body).toMatchObject({ amount: 125, currency: 'EGP', status: PaymentStatus.PENDING });
    const [, stripeOptions] = stripeFetch.mock.calls[0] as [string, RequestInit];
    expect(String(stripeOptions.body)).toContain('amount=12500');
    expect(String(stripeOptions.body)).toContain('currency=egp');

    const nonPlatformBookingId = await createFlightBooking({ currency: 'EUR' });
    const rejected = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'FLIGHT', bookingId: nonPlatformBookingId, paymentMethodId: 'pm_card_visa' }).expect(400);
    expect(rejected.body.code).toBe('INVALID_PAYMENT_AMOUNT');
    expect(stripeFetch).toHaveBeenCalledTimes(1);
  });

  it('refuses payment for a flight hold until every passenger detail is present', async () => {
    const flightBookingId = new Types.ObjectId();
    await flightBookings.create({
      _id: flightBookingId,
      userId: new Types.ObjectId(user.id), status: BookingStatus.PENDING_PAYMENT, tripType: TripType.ONE_WAY,
      segments: [{ direction: SegmentDirection.OUTBOUND, flightId: new Types.ObjectId(), cabinId: new Types.ObjectId(), cabinClass: CabinClass.ECONOMY, airlineId: new Types.ObjectId(), flightNumber: 'TST100', departureAirport: 'CAI', arrivalAirport: 'FRA', departureAt: new Date('2030-01-01T10:00:00Z'), arrivalAt: new Date('2030-01-01T14:00:00Z'), unitFare: 100, freeBags: 1, maxBagKg: 23 }],
      passengerCounts: { adults: 1, children: 0, infants: 0 }, seatCount: 1, passengers: [],
      pricing: { fareTotal: 100, baggageTotal: 0, total: 100, currency: 'EGP' }, policySnapshot: { cancellationTiers: [] },
      policyAcceptance: { acceptedAt: new Date(), policySnapshot: { cancellationTiers: [] } }, expiresAt: new Date(Date.now() + 600_000),
      firstDepartureAt: new Date('2030-01-01T10:00:00Z'), lastArrivalAt: new Date('2030-01-01T14:00:00Z'),
    });

    const response = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: BookingType.FLIGHT, bookingId: flightBookingId.toString(), paymentMethodId: 'pm_card_visa' }).expect(409);

    expect(response.body.code).toBe('FLIGHT_PASSENGERS_INCOMPLETE');
    expect(stripeFetch).not.toHaveBeenCalled();
  });

  it('marks a Stripe-cancelled expired intent handled so the expiry job does not retry forever', async () => {
    const bookingId = await createBooking();
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.EXPIRED } });
    const payment = await payments.create({ bookingType: BookingType.HOTEL, bookingId: new Types.ObjectId(bookingId), userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', stripePaymentIntentId: 'pi_member6_already_canceled', status: PaymentStatus.PENDING, activeAttempt: true, attempt: 1 });
    stripeFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'payment_intent_unexpected_state' } }), { status: 400 }))
      .mockResolvedValueOnce(stripeResponse({ id: payment.stripePaymentIntentId, status: 'canceled' }));
    const service = t.app.get(PaymentsService);

    expect(await service.cancelExpiredPaymentIntents()).toBe(1);
    expect(await payments.findById(payment._id).lean()).toMatchObject({ status: PaymentStatus.CANCELLED, activeAttempt: false });
    expect(await service.cancelExpiredPaymentIntents()).toBe(0);
    expect(stripeFetch).toHaveBeenCalledTimes(2);
  });

  it('records a full refund when an expired Stripe intent already succeeded before cancellation', async () => {
    const bookingId = await createBooking();
    await bookings.updateOne({ _id: bookingId }, { $set: { status: BookingStatus.EXPIRED } });
    const payment = await payments.create({ bookingType: BookingType.HOTEL, bookingId: new Types.ObjectId(bookingId), userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', stripePaymentIntentId: 'pi_member6_expired_succeeded', status: PaymentStatus.PENDING, activeAttempt: true, attempt: 1 });
    stripeFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'payment_intent_unexpected_state' } }), { status: 400 }))
      .mockResolvedValueOnce(stripeResponse({ id: payment.stripePaymentIntentId, status: 'succeeded' }))
      .mockResolvedValueOnce(stripeResponse({ id: 're_member6_expired_succeeded', status: 'succeeded' }));
    const service = t.app.get(PaymentsService);

    expect(await service.cancelExpiredPaymentIntents()).toBe(1);
    expect(await payments.findById(payment._id).lean()).toMatchObject({ status: PaymentStatus.SUCCEEDED, activeAttempt: false });
    expect(await refunds.findOne({ paymentId: payment._id }).lean()).toMatchObject({ amount: 100, refundPercent: 100, status: RefundStatus.REFUNDED });
    expect(stripeFetch).toHaveBeenCalledTimes(3);
  });

  it('lets flight cancellation create its refund in the booking transaction and process it after commit', async () => {
    const bookingId = new Types.ObjectId();
    await flightBookings.create({
      _id: bookingId, userId: new Types.ObjectId(user.id), status: BookingStatus.CANCELLED, tripType: TripType.ONE_WAY,
      segments: [{ direction: SegmentDirection.OUTBOUND, flightId: new Types.ObjectId(), cabinId: new Types.ObjectId(), cabinClass: CabinClass.ECONOMY, airlineId: new Types.ObjectId(), flightNumber: 'TST200', departureAirport: 'CAI', arrivalAirport: 'FRA', departureAt: new Date('2030-01-01T10:00:00Z'), arrivalAt: new Date('2030-01-01T14:00:00Z'), unitFare: 100, freeBags: 1, maxBagKg: 23 }],
      passengerCounts: { adults: 1, children: 0, infants: 0 }, seatCount: 1, passengers: [],
      pricing: { fareTotal: 100, baggageTotal: 0, total: 100, currency: 'EGP' }, policySnapshot: { cancellationTiers: [] },
      expiresAt: new Date(Date.now() - 600_000), firstDepartureAt: new Date('2030-01-01T10:00:00Z'), lastArrivalAt: new Date('2030-01-01T14:00:00Z'),
    });
    const [payment] = await payments.create([{ bookingType: BookingType.FLIGHT, bookingId, userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', stripePaymentIntentId: 'pi_member6_flight_cancel', status: PaymentStatus.SUCCEEDED, activeAttempt: false, attempt: 1 }]);
    const service = t.app.get(PaymentsService);
    const session = await flightBookings.db.startSession();
    let refundId: string | undefined;
    try {
      await session.withTransaction(async () => {
        refundId = await service.createFlightCancellationRefund({ bookingId: bookingId.toString(), userId: user.id, refundAmount: 100, refundPercent: 100, cancelledBy: CancelledBy.PROVIDER }, session);
      });
    } finally {
      await session.endSession();
    }
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 're_member6_flight_cancel', status: 'succeeded' }));

    await service.processCancellationRefund(refundId!);

    expect(await refunds.findOne({ paymentId: payment._id }).lean()).toMatchObject({ amount: 100, refundPercent: 100, cancelledBy: CancelledBy.PROVIDER, status: RefundStatus.REFUNDED });
  });

  it('documents response DTO schemas for payment, webhook, policy, cancellation and refund routes', async () => {
    const docs = await t.http.get('/api/docs-json').expect(200);
    const paths = docs.body.paths;
    expect(paths['/api/payments'].post.responses['201'].content['application/json'].schema.$ref).toContain('PaymentAttemptResponseDto');
    expect(paths['/api/payments/{id}'].get.responses['200'].content['application/json'].schema.$ref).toContain('PaymentDetailsResponseDto');
    expect(paths['/api/payments/webhook'].post.responses['200'].content['application/json'].schema.$ref).toContain('WebhookReceiptResponseDto');
    expect(paths['/api/bookings/{type}/{id}/policies'].get.responses['200'].content['application/json'].schema.$ref).toContain('PoliciesResponseDto');
    expect(paths['/api/hotel-bookings/{id}/cancel'].post.responses['201'].content['application/json'].schema.$ref).toContain('HotelCancellationResponseDto');
    expect(paths['/api/refunds/{id}'].get.responses['200'].content['application/json'].schema.$ref).toContain('RefundResponseDto');
  });

  it('returns the stored hotel policy and refuses payment until the user accepts it', async () => {
    const bookingId = await createBooking();
    const policies = await t.http.get(`/api/bookings/HOTEL/${bookingId}/policies`).set(...asUser(user)).expect(200);
    expect(policies.body.policies).toMatchObject({ checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [{ daysBefore: 0, refundPercent: 100 }] });

    const payment = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(409);
    expect(payment.body.code).toBe('POLICIES_NOT_ACCEPTED');
    expect(stripeFetch).not.toHaveBeenCalled();

    await t.http.post(`/api/bookings/HOTEL/${bookingId}/accept-policies`).set(...asUser(user)).send({ accepted: true }).expect(200);
    const stored = await bookings.findById(bookingId).lean();
    expect(stored?.policyAcceptance?.acceptedAt).toBeInstanceOf(Date);
    expect(stored?.policyAcceptance?.policySnapshot).toMatchObject({ checkInTime: '14:00', checkOutTime: '12:00' });
  });

  it('creates a server-priced EGP PaymentIntent and stores only its id and status', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValue(stripeResponse({ id: 'pi_member6_create', status: 'requires_action', client_secret: 'pi_client_secret' }));

    const response = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);

    expect(response.body).toMatchObject({ stripePaymentIntentId: 'pi_member6_create', status: PaymentStatus.PENDING, amount: 100, currency: 'EGP', attempt: 1, clientSecret: 'pi_client_secret' });
    const [url, options] = stripeFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/payment_intents');
    expect(String(options.body)).toContain('amount=10000');
    expect(String(options.body)).toContain('currency=egp');
    expect(String(options.body)).toContain('automatic_payment_methods%5Benabled%5D=true');
    expect(String(options.body)).toContain('automatic_payment_methods%5Ballow_redirects%5D=never');
    expect(String(options.body)).toContain(encodeURIComponent(`metadata[booking_id]`));
    const stored = await payments.findById(response.body.id).lean();
    expect(stored).toMatchObject({ amount: 100, currency: 'EGP', status: PaymentStatus.PENDING, stripePaymentIntentId: 'pi_member6_create' });
    expect(stored).not.toHaveProperty('paymentMethodId');
    await t.http.get(`/api/payments/${response.body.id}`).set(...asUser(otherUser)).expect(404);
  });

  it('confirms only on a signed webhook, releases the hold, and ignores duplicate delivery', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValue(stripeResponse({ id: 'pi_member6_webhook', status: 'succeeded', client_secret: 'pi_secret' }));
    const created = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    expect((await bookings.findById(bookingId).lean())?.status).toBe(BookingStatus.PENDING_PAYMENT);

    const event = paymentSucceededEvent('evt_member6_succeeded', created.body.stripePaymentIntentId, bookingId, 10000);
    await sendWebhook(event, 'invalid').expect(400);
    const accepted = await sendWebhook(event, signatureFor(event)).expect(200);
    expect(accepted.body).toMatchObject({ received: true, duplicate: false });
    const confirmed = await bookings.findById(bookingId).lean();
    expect(confirmed).toMatchObject({ status: BookingStatus.CONFIRMED, reference: expect.stringMatching(/^HB-[A-F0-9]{6}$/) });
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.HELD })).toBe(0);
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(2);
    expect(await payments.findById(created.body.id).lean()).toMatchObject({ status: PaymentStatus.SUCCEEDED });
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.BOOKING_CONFIRMED })).toBe(1);

    const duplicate = await sendWebhook(event, signatureFor(event)).expect(200);
    expect(duplicate.body).toMatchObject({ received: true, duplicate: true });
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.BOOKING_CONFIRMED })).toBe(1);
  });

  it('rejects a signed success event whose amount or currency does not match the stored payment', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_mismatch', status: 'requires_action', client_secret: 'pi_secret' }));
    const created = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);

    const wrongAmount = paymentSucceededEvent('evt_member6_wrong_amount', created.body.stripePaymentIntentId, bookingId, 5000);
    const amountResponse = await sendWebhook(wrongAmount, signatureFor(wrongAmount)).expect(400);
    expect(amountResponse.body.code).toBe('STRIPE_PAYMENT_MISMATCH');

    const wrongCurrency = paymentSucceededEvent('evt_member6_wrong_currency', created.body.stripePaymentIntentId, bookingId, 10000);
    wrongCurrency.data.object.currency = 'eur';
    const currencyResponse = await sendWebhook(wrongCurrency, signatureFor(wrongCurrency)).expect(400);
    expect(currencyResponse.body.code).toBe('STRIPE_PAYMENT_MISMATCH');

    expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.PENDING_PAYMENT });
    expect(await bookings.findById(bookingId).lean()).not.toHaveProperty('reference');
    expect(await payments.findById(created.body.id).lean()).toMatchObject({ status: PaymentStatus.PENDING });
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(0);
    expect(await notifications.countDocuments({ type: NotificationType.BOOKING_CONFIRMED })).toBe(0);
  });

  describe('syncPaymentFromStripe: the webhook success path, started from the stored payment (PAY-01, A-68)', () => {
    async function paidHold(intentId: string) {
      const bookingId = await createBooking();
      await acceptPolicies(bookingId);
      stripeFetch.mockResolvedValueOnce(stripeResponse({ id: intentId, status: 'succeeded' }));
      const created = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
      return { bookingId, paymentId: String(created.body.id), intentId };
    }
    const succeededIntent = (intentId: string, bookingId: string, overrides: object = {}) =>
      stripeResponse({ id: intentId, status: 'succeeded', amount_received: 10000, currency: 'egp', metadata: { booking_type: 'HOTEL', booking_id: bookingId }, ...overrides });

    it('re-reads the PaymentIntent from Stripe, confirms the booking once, and a later webhook changes nothing', async () => {
      const { bookingId, paymentId, intentId } = await paidHold('pi_member6_sync');
      stripeFetch.mockResolvedValueOnce(succeededIntent(intentId, bookingId));

      const synced = await t.app.get(PaymentsService).syncPaymentFromStripe(paymentId);
      expect(synced).toEqual({ id: paymentId, status: PaymentStatus.SUCCEEDED, stripeStatus: 'succeeded', changed: true });
      const [url, options] = stripeFetch.mock.calls[1] as [string, RequestInit];
      expect(url).toBe(`https://api.stripe.com/v1/payment_intents/${intentId}`);
      expect(options.method).toBe('GET');
      const confirmed = await bookings.findById(bookingId).lean();
      expect(confirmed).toMatchObject({ status: BookingStatus.CONFIRMED, reference: expect.stringMatching(/^HB-[A-F0-9]{6}$/) });
      expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(2);
      const paidAt = (await payments.findById(paymentId).lean())!.succeededAt;

      // Calling it again does nothing and does not even ask Stripe.
      expect(await t.app.get(PaymentsService).syncPaymentFromStripe(paymentId)).toEqual({ id: paymentId, status: PaymentStatus.SUCCEEDED, changed: false });
      expect(stripeFetch).toHaveBeenCalledTimes(2);

      // The signed webhook for the same PaymentIntent arrives afterwards: accepted, nothing changes.
      const event = paymentSucceededEvent('evt_member6_after_sync', intentId, bookingId, 10000);
      await sendWebhook(event, signatureFor(event)).expect(200);
      expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.CONFIRMED, reference: confirmed!.reference });
      expect((await payments.findById(paymentId).lean())!.succeededAt).toEqual(paidAt);
      expect(await refunds.countDocuments({})).toBe(0);
      expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.BOOKING_CONFIRMED })).toBe(1);
    });

    it('does nothing when the webhook confirmed the booking first', async () => {
      const { bookingId, paymentId, intentId } = await paidHold('pi_member6_webhook_first');
      const event = paymentSucceededEvent('evt_member6_webhook_first', intentId, bookingId, 10000);
      await sendWebhook(event, signatureFor(event)).expect(200);
      const reference = (await bookings.findById(bookingId).lean())!.reference;

      expect(await t.app.get(PaymentsService).syncPaymentFromStripe(paymentId)).toMatchObject({ status: PaymentStatus.SUCCEEDED, changed: false });
      expect(stripeFetch).toHaveBeenCalledTimes(1);
      expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.CONFIRMED, reference });
      expect(await notifications.countDocuments({ type: NotificationType.BOOKING_CONFIRMED })).toBe(1);
    });

    it('refuses a PaymentIntent whose amount, currency or booking does not match, and leaves an unpaid one alone', async () => {
      const { bookingId, paymentId, intentId } = await paidHold('pi_member6_sync_mismatch');
      stripeFetch
        .mockResolvedValueOnce(succeededIntent(intentId, bookingId, { amount_received: 5000 }))
        .mockResolvedValueOnce(succeededIntent(intentId, bookingId, { currency: 'eur' }))
        .mockResolvedValueOnce(succeededIntent(intentId, bookingId, { metadata: { booking_type: 'HOTEL', booking_id: new Types.ObjectId().toString() } }))
        .mockResolvedValueOnce(stripeResponse({ id: intentId, status: 'requires_payment_method' }));
      for (let i = 0; i < 3; i++) {
        await expect(t.app.get(PaymentsService).syncPaymentFromStripe(paymentId)).rejects.toMatchObject({ response: { code: 'STRIPE_PAYMENT_MISMATCH' } });
      }
      expect(await t.app.get(PaymentsService).syncPaymentFromStripe(paymentId)).toEqual({ id: paymentId, status: PaymentStatus.PENDING, stripeStatus: 'requires_payment_method', changed: false });

      expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.PENDING_PAYMENT });
      expect(await payments.findById(paymentId).lean()).toMatchObject({ status: PaymentStatus.PENDING });
      expect(await notifications.countDocuments({ type: NotificationType.BOOKING_CONFIRMED })).toBe(0);
    });

    it('refunds in full instead of confirming when the hold had already expired', async () => {
      const { bookingId, paymentId, intentId } = await paidHold('pi_member6_sync_late');
      await bookings.updateOne({ _id: bookingId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      stripeFetch
        .mockResolvedValueOnce(succeededIntent(intentId, bookingId))
        .mockResolvedValueOnce(stripeResponse({ id: 're_member6_sync_late', status: 'succeeded' }));

      await t.app.get(PaymentsService).syncPaymentFromStripe(paymentId);
      expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.EXPIRED });
      expect(await refunds.findOne({ paymentId: new Types.ObjectId(paymentId) }).lean()).toMatchObject({ status: RefundStatus.REFUNDED, refundPercent: 100 });
    });
  });

  it('does not confirm a hold whose success event arrives after expiry, releases its rooms and refunds in full', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch
      .mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_late', status: 'requires_action', client_secret: 'pi_secret' }))
      .mockResolvedValueOnce(stripeResponse({ id: 're_member6_late', status: 'succeeded' }));
    const created = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    await bookings.updateOne({ _id: bookingId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const event = paymentSucceededEvent('evt_member6_late', created.body.stripePaymentIntentId, bookingId, 10000);
    await sendWebhook(event, signatureFor(event)).expect(200);

    expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.EXPIRED });
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId) })).toBe(0);
    expect(await refunds.findOne({ paymentId: new Types.ObjectId(created.body.id) }).lean()).toMatchObject({ status: RefundStatus.REFUNDED, amount: 100, currency: 'EGP', refundPercent: 100 });
    expect(await notifications.countDocuments({ type: NotificationType.BOOKING_CONFIRMED })).toBe(0);
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.REFUND_CREATED, title: 'Late payment refund' })).toBe(1);
  });

  it('keeps a failed payment unconfirmed and notifies the traveller', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_webhook_failed', status: 'requires_action', client_secret: 'pi_secret' }));
    const created = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    const event = {
      id: 'evt_member6_payment_failed', type: 'payment_intent.payment_failed',
      data: { object: { id: created.body.stripePaymentIntentId, last_payment_error: { message: 'Card declined' } } },
    };

    await sendWebhook(event, signatureFor(event)).expect(200);

    expect(await payments.findById(created.body.id).lean()).toMatchObject({ status: PaymentStatus.FAILED, activeAttempt: false });
    expect(await bookings.findById(bookingId).lean()).toMatchObject({ status: BookingStatus.PENDING_PAYMENT });
    expect(await notifications.findOne({ userId: new Types.ObjectId(user.id), type: NotificationType.PAYMENT_FAILED }).lean()).toMatchObject({ title: 'Payment failed' });
  });

  it('cancels the whole hotel booking and records its policy refund', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch
      .mockResolvedValueOnce(stripeResponse({ id: 'pi_member6_cancel', status: 'succeeded', client_secret: 'pi_secret' }))
      .mockResolvedValueOnce(stripeResponse({ id: 're_member6_cancel', status: 'succeeded' }));
    const created = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);
    const event = paymentSucceededEvent('evt_member6_cancel', created.body.stripePaymentIntentId, bookingId, 10000);
    await sendWebhook(event, signatureFor(event)).expect(200);

    const { preview, cancellation: cancelled } = await previewAndConfirmHotelCancellation(bookingId);
    expect(preview.body).toMatchObject({ status: BookingStatus.CONFIRMED, confirmationRequired: true, cancellation: { refundPercent: 100, refundAmount: 100 } });
    expect(cancelled.body).toMatchObject({ status: BookingStatus.CANCELLED, cancellation: { refundPercent: 100, refundAmount: 100 } });
    const refundId = cancelled.body.cancellation.refundId;
    expect(await refunds.findById(refundId).lean()).toMatchObject({ status: RefundStatus.REFUNDED, amount: 100, currency: 'EGP' });
    await t.http.get(`/api/refunds/${refundId}`).set(...asUser(user)).expect(200);
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(0);
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.BOOKING_CANCELLED })).toBe(1);
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.REFUND_CREATED })).toBe(1);
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.REFUND_STATUS_CHANGED, title: 'Refund completed' })).toBe(1);
    expect(stripeFetch).toHaveBeenCalledTimes(2);
  });

  it('marks rejected Stripe refunds FAILED and notifies the owner', async () => {
    const bookingId = new Types.ObjectId();
    const [payment] = await payments.create([{ bookingType: BookingType.HOTEL, bookingId, userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', stripePaymentIntentId: 'pi_member6_refund_failed', status: PaymentStatus.SUCCEEDED, activeAttempt: false, attempt: 1 }]);
    const [refund] = await refunds.create([{ paymentId: payment._id, bookingType: BookingType.HOTEL, bookingId, userId: new Types.ObjectId(user.id), amount: 100, currency: 'EGP', refundPercent: 100, cancelledBy: CancelledBy.USER, status: RefundStatus.PENDING }]);
    stripeFetch.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Charge is no longer refundable.' } }), { status: 400 }));

    await t.app.get(PaymentsService).processCancellationRefund(refund._id.toString());

    expect(await refunds.findById(refund._id).lean()).toMatchObject({ status: RefundStatus.FAILED, failureMessage: 'Charge is no longer refundable.' });
    expect(await notifications.findOne({ userId: new Types.ObjectId(user.id), type: NotificationType.REFUND_STATUS_CHANGED }).lean()).toMatchObject({ title: 'Refund failed', message: 'Charge is no longer refundable.' });
  });

  it('ACC-15: refuses payment for a hotel hold after an admin deactivates the hotel (A-63)', async () => {
    const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'acc15-admin@travel.test', role: Role.ADMIN };
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    const hotelId = String((await bookings.findById(bookingId).lean())!.hotelId);
    await t.http.patch(`/api/admin/providers/hotel/${hotelId}/deactivate`).set(...asUser(admin)).expect(200);

    const refused = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(409);
    expect(refused.body.code).toBe('PROVIDER_INACTIVE');
    expect(stripeFetch).not.toHaveBeenCalled();
    expect(await payments.countDocuments({ bookingId: new Types.ObjectId(bookingId) })).toBe(0);
  });

  it('ACC-15: refuses payment for a flight hold whose airline was deactivated (A-63)', async () => {
    const bookingId = await createFlightBooking();
    const airlineId = (await flightBookings.findById(bookingId).lean())!.segments[0].airlineId;
    await t.connection.model('Airline').create({ _id: airlineId, name: 'Inactive Air', code: 'IN', isActive: false });

    const refused = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'FLIGHT', bookingId, paymentMethodId: 'pm_card_visa' }).expect(409);
    expect(refused.body.code).toBe('PROVIDER_INACTIVE');
    expect(stripeFetch).not.toHaveBeenCalled();
  });

  async function createBooking(options: { timezone?: string; checkIn?: string; cancellationTiers?: { daysBefore: number; refundPercent: number }[] } = {}): Promise<string> {
    const suffix = ++hotelCounter;
    const timezone = options.timezone ?? 'UTC';
    const checkIn = options.checkIn ?? '2030-01-01';
    const checkOut = addDays(checkIn, 2);
    const cityId = `member6-payment-city-${suffix}`;
    await t.app.get(getModelToken(City.name)).create({ _id: cityId, cityId, name: 'Payment Test City', countryCode: 'DE', timezone });
    const hotel = await hotels.create({ name: `Payment Hotel ${suffix}`, address: '1 Payment Street', cityId, countryCode: 'DE', starClass: 4, policies: { checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: options.cancellationTiers ?? [{ daysBefore: 0, refundPercent: 100 }] } });
    const room = await rooms.create({ hotelId: hotel._id, name: `P-${suffix}`, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 50, availabilityRanges: [{ startDate: dateOnlyToUtc(addDays(checkIn, -2)), endDate: dateOnlyToUtc(addDays(checkOut, 2)) }], isActive: true });
    const response = await t.http.post('/api/hotel-bookings').set(...asUser(user)).send({ hotelId: hotel._id.toString(), checkIn, checkOut, rooms: [{ roomId: room._id.toString(), adults: 1, childrenAges: [] }] }).expect(201);
    return String(response.body._id ?? response.body.id);
  }

  async function previewAndConfirmHotelCancellation(bookingId: string) {
    const preview = await t.http.post(`/api/hotel-bookings/${bookingId}/cancel`).set(...asUser(user)).send({ confirm: false }).expect(201);
    const cancellation = await t.http.post(`/api/hotel-bookings/${bookingId}/cancel`).set(...asUser(user)).send({
      confirm: true,
      expectedRefundAmount: preview.body.cancellation.refundAmount,
      expectedRefundPercent: preview.body.cancellation.refundPercent,
    }).expect(201);
    return { preview, cancellation };
  }

  async function createFlightBooking(options: { currency?: string; accepted?: boolean } = {}): Promise<string> {
    const bookingId = new Types.ObjectId();
    const policySnapshot = {
      cancellationTiers: [{ daysBefore: 0, refundPercent: 50 }],
      baggagePolicy: { extraBagPrice: 20, maxExtraBags: 1 },
    };
    await flightBookings.create({
      _id: bookingId,
      userId: new Types.ObjectId(user.id), status: BookingStatus.PENDING_PAYMENT, tripType: TripType.ONE_WAY,
      segments: [{ direction: SegmentDirection.OUTBOUND, flightId: new Types.ObjectId(), cabinId: new Types.ObjectId(), cabinClass: CabinClass.ECONOMY, airlineId: new Types.ObjectId(), flightNumber: 'TST300', departureAirport: 'CAI', arrivalAirport: 'FRA', departureAt: new Date('2030-01-01T10:00:00Z'), arrivalAt: new Date('2030-01-01T14:00:00Z'), unitFare: 100, freeBags: 1, maxBagKg: 23 }],
      passengerCounts: { adults: 1, children: 0, infants: 0 }, seatCount: 1,
      passengers: [{ type: PassengerType.ADULT, fullName: 'Test Passenger', dateOfBirth: new Date('1998-04-15T00:00:00Z'), documentNumber: 'P1234567', extraBags: [] }],
      pricing: { fareTotal: 100, baggageTotal: 25, total: 125, currency: options.currency ?? 'EGP' },
      policySnapshot,
      ...(options.accepted === false ? {} : { policyAcceptance: { acceptedAt: new Date(), policySnapshot } }),
      expiresAt: new Date(Date.now() + 600_000),
      firstDepartureAt: new Date('2030-01-01T10:00:00Z'), lastArrivalAt: new Date('2030-01-01T14:00:00Z'),
    });
    return bookingId.toString();
  }

  async function acceptPolicies(bookingId: string) {
    await t.http.post(`/api/bookings/HOTEL/${bookingId}/accept-policies`).set(...asUser(user)).send({ accepted: true }).expect(200);
  }

  function paymentSucceededEvent(id: string, intentId: string, bookingId: string, amount: number) {
    return { id, type: 'payment_intent.succeeded', data: { object: { id: intentId, status: 'succeeded', amount_received: amount, currency: 'egp', metadata: { booking_type: 'HOTEL', booking_id: bookingId } } } };
  }

  function signatureFor(event: object): string {
    const timestamp = Math.floor(Date.now() / 1000);
    const raw = JSON.stringify(event);
    const v1 = createHmac('sha256', WEBHOOK_SECRET).update(`${timestamp}.${raw}`).digest('hex');
    return `t=${timestamp},v1=${v1}`;
  }

  function sendWebhook(event: object, signature: string | undefined) {
    const test = t.http.post('/api/payments/webhook').set('Content-Type', 'application/json').send(JSON.stringify(event));
    return signature ? test.set('stripe-signature', signature) : test;
  }

  function stripeResponse(payload: object) {
    return new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  function restoreEnv(key: string, value: string | undefined) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});
