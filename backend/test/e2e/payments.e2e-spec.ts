import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { createHmac } from 'node:crypto';
import type { AuthUser } from '../../src/common/auth/auth-user';
import { BookingStatus, PaymentStatus, RefundStatus, Role, RoomNightKind } from '../../src/common/enums';
import { HotelBooking, HotelBookingDocument } from '../../src/hotel-bookings/schemas/hotel-booking.schema';
import { Hotel, HotelDocument } from '../../src/hotels/schemas/hotel.schema';
import { Room, RoomDocument } from '../../src/hotels/schemas/room.schema';
import { RoomNight, RoomNightDocument } from '../../src/hotels/schemas/room-night.schema';
import { Notification, NotificationType } from '../../src/notifications/schemas/notification.schema';
import { City } from '../../src/reference-data/schemas/city.schema';
import { Payment, PaymentDocument } from '../../src/payments/schemas/payment.schema';
import { Refund, RefundDocument } from '../../src/payments/schemas/refund.schema';
import { asUser, createTestApp, TestApp } from '../utils/test-app';

const WEBHOOK_SECRET = 'whsec_member6_e2e_test_secret';
const STRIPE_SECRET = 'sk_test_member6_e2e_fake_key';

describe('Member 6 policies, payments and refunds (PAY-01, PAY-02, PAY-03, PAY-04)', () => {
  let t: TestApp;
  let hotels: Model<HotelDocument>;
  let rooms: Model<RoomDocument>;
  let bookings: Model<HotelBookingDocument>;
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
    await t.app.get(getModelToken(City.name)).create({ _id: 'member6-payment-city', cityId: 'member6-payment-city', name: 'Payment Test City', countryCode: 'DE', timezone: 'UTC' });
    await Promise.all([hotels.init(), rooms.init(), bookings.init(), roomNights.init(), payments.init(), refunds.init()]);
  });

  afterAll(async () => {
    stripeFetch?.mockRestore();
    await t.close();
    restoreEnv('STRIPE_SECRET_KEY', originalStripeSecret);
    restoreEnv('STRIPE_WEBHOOK_SECRET', originalWebhookSecret);
  });

  beforeEach(async () => {
    stripeFetch = jest.spyOn(globalThis, 'fetch');
    await Promise.all([refunds.deleteMany({}), payments.deleteMany({}), roomNights.deleteMany({}), bookings.deleteMany({}), rooms.deleteMany({}), hotels.deleteMany({}), notifications.deleteMany({})]);
  });

  afterEach(() => { stripeFetch.mockRestore(); });

  it('restricts policy and payment endpoints to traveller accounts', async () => {
    const admin: AuthUser = { id: new Types.ObjectId().toString(), email: 'admin@travel.test', role: Role.ADMIN };
    const bookingId = new Types.ObjectId().toString();

    await t.http.get(`/api/bookings/HOTEL/${bookingId}/policies`).set(...asUser(admin)).expect(403);
    await t.http.post('/api/payments').set(...asUser(admin)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(403);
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

  it('creates a server-priced USD PaymentIntent and stores only its id and status', async () => {
    const bookingId = await createBooking();
    await acceptPolicies(bookingId);
    stripeFetch.mockResolvedValue(stripeResponse({ id: 'pi_member6_create', status: 'requires_action', client_secret: 'pi_client_secret' }));

    const response = await t.http.post('/api/payments').set(...asUser(user)).send({ bookingType: 'HOTEL', bookingId, paymentMethodId: 'pm_card_visa' }).expect(201);

    expect(response.body).toMatchObject({ stripePaymentIntentId: 'pi_member6_create', status: PaymentStatus.PENDING, amount: 100, currency: 'USD', attempt: 1, clientSecret: 'pi_client_secret' });
    const [url, options] = stripeFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/payment_intents');
    expect(String(options.body)).toContain('amount=10000');
    expect(String(options.body)).toContain('currency=usd');
    expect(String(options.body)).toContain(encodeURIComponent(`metadata[booking_id]`));
    const stored = await payments.findById(response.body.id).lean();
    expect(stored).toMatchObject({ amount: 100, currency: 'USD', status: PaymentStatus.PENDING, stripePaymentIntentId: 'pi_member6_create' });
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
    expect(confirmed).toMatchObject({ status: BookingStatus.CONFIRMED, reference: expect.stringMatching(/^BK-/) });
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.HELD })).toBe(0);
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(2);
    expect(await payments.findById(created.body.id).lean()).toMatchObject({ status: PaymentStatus.SUCCEEDED });
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.BOOKING_CONFIRMED })).toBe(1);

    const duplicate = await sendWebhook(event, signatureFor(event)).expect(200);
    expect(duplicate.body).toMatchObject({ received: true, duplicate: true });
    expect(await notifications.countDocuments({ userId: new Types.ObjectId(user.id), type: NotificationType.BOOKING_CONFIRMED })).toBe(1);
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

    const cancelled = await t.http.post(`/api/hotel-bookings/${bookingId}/cancel`).set(...asUser(user)).expect(201);
    expect(cancelled.body).toMatchObject({ status: BookingStatus.CANCELLED, cancellation: { refundPercent: 100, refundAmount: 100 } });
    const refundId = cancelled.body.cancellation.refundId;
    expect(await refunds.findById(refundId).lean()).toMatchObject({ status: RefundStatus.REFUNDED, amount: 100, currency: 'USD' });
    await t.http.get(`/api/refunds/${refundId}`).set(...asUser(user)).expect(200);
    expect(await roomNights.countDocuments({ bookingId: new Types.ObjectId(bookingId), kind: RoomNightKind.BOOKED })).toBe(0);
    expect(stripeFetch).toHaveBeenCalledTimes(2);
  });

  async function createBooking(): Promise<string> {
    const suffix = ++hotelCounter;
    const hotel = await hotels.create({ name: `Payment Hotel ${suffix}`, address: '1 Payment Street', cityId: 'member6-payment-city', countryCode: 'DE', starClass: 4, policies: { checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: [{ daysBefore: 0, refundPercent: 100 }] } });
    const room = await rooms.create({ hotelId: hotel._id, name: `P-${suffix}`, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 50, availabilityRanges: [{ startDate: new Date('2029-12-31T00:00:00Z'), endDate: new Date('2030-01-05T00:00:00Z') }], isActive: true });
    const response = await t.http.post('/api/hotel-bookings').set(...asUser(user)).send({ hotelId: hotel._id.toString(), checkIn: '2030-01-01', checkOut: '2030-01-03', rooms: [{ roomId: room._id.toString(), adults: 1, childrenAges: [] }] }).expect(201);
    return String(response.body._id ?? response.body.id);
  }

  async function acceptPolicies(bookingId: string) {
    await t.http.post(`/api/bookings/HOTEL/${bookingId}/accept-policies`).set(...asUser(user)).send({ accepted: true }).expect(200);
  }

  function paymentSucceededEvent(id: string, intentId: string, bookingId: string, amount: number) {
    return { id, type: 'payment_intent.succeeded', data: { object: { id: intentId, status: 'succeeded', amount_received: amount, currency: 'usd', metadata: { booking_type: 'HOTEL', booking_id: bookingId } } } };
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
