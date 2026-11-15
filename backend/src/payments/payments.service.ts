import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ClientSession, Model, Types } from 'mongoose';
import { DateTime } from 'luxon';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { CabinInventoryService } from '../flights/cabin-inventory.service';
import { RoomNight } from '../hotels/schemas/room-night.schema';
import { City } from '../reference-data/schemas/city.schema';
import { toMinorUnits } from '../common/money';
import { roundMoney } from '../common/money';
import { BookingStatus, BookingType, CancelledBy, ExpiryReason, PaymentStatus, RefundStatus, RoomNightKind } from '../common/enums';
import { AppEnv } from '../config/env.validation';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schema';
import { AcceptPoliciesDto } from './dto/booking-policy.dto';
import { CreatePaymentDto, RetryPaymentDto } from './dto/payment.dto';
import { Payment } from './schemas/payment.schema';
import { Refund } from './schemas/refund.schema';
import { WebhookEvent } from './schemas/webhook-event.schema';

interface StripePaymentIntent {
  id: string;
  status: string;
  client_secret?: string;
  last_payment_error?: { message?: string };
}

interface StripeEvent {
  id: string;
  type: string;
  data: { object: StripePaymentIntent & { amount_received?: number; currency?: string; metadata?: Record<string, string>; status?: string; failure_reason?: string; last_payment_error?: { message?: string } } };
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectModel(FlightBooking.name) private readonly flightBookings: Model<FlightBooking>,
    @InjectModel(HotelBooking.name) private readonly hotelBookings: Model<HotelBooking>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(Refund.name) private readonly refunds: Model<Refund>,
    @InjectModel(WebhookEvent.name) private readonly webhookEvents: Model<WebhookEvent>,
    @InjectModel(RoomNight.name) private readonly roomNights: Model<RoomNight>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    private readonly config: ConfigService<AppEnv, true>,
    private readonly inventory: CabinInventoryService,
    private readonly notifications: NotificationsService,
  ) {}

  async createPayment(userId: string, dto: CreatePaymentDto) {
    return this.startPayment(userId, dto.bookingType, dto.bookingId, dto.paymentMethodId, 1);
  }

  async retryPayment(userId: string, paymentId: string, dto: RetryPaymentDto) {
    if (!Types.ObjectId.isValid(paymentId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Payment id is invalid.' });
    const previous = await this.payments.findOne({ _id: new Types.ObjectId(paymentId), userId: new Types.ObjectId(userId) }).lean();
    if (!previous) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
    const attempts = await this.payments.countDocuments({ bookingType: previous.bookingType, bookingId: previous.bookingId });
    return this.startPayment(userId, previous.bookingType, previous.bookingId.toString(), dto.paymentMethodId, attempts + 1);
  }

  async getPayment(userId: string, paymentId: string) {
    if (!Types.ObjectId.isValid(paymentId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Payment id is invalid.' });
    const payment = await this.payments.findOne({ _id: new Types.ObjectId(paymentId), userId: new Types.ObjectId(userId) }).lean();
    if (!payment) throw new NotFoundException({ code: 'PAYMENT_NOT_FOUND', message: 'Payment not found.' });
    return payment;
  }

  async cancelHotel(userId: string, bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Booking id is invalid.' });
    const owner = new Types.ObjectId(userId);
    const bookingIdObject = new Types.ObjectId(bookingId);
    const booking = await this.hotelBookings.findOne({ _id: bookingIdObject, userId: owner }).lean();
    if (!booking) throw new NotFoundException({ code: 'HOTEL_BOOKING_NOT_FOUND', message: 'Hotel booking not found.' });
    if (booking.status !== BookingStatus.CONFIRMED) throw new ConflictException({ code: 'BOOKING_NOT_CANCELLABLE', message: 'Only a Confirmed reservation may be cancelled.' });
    const city = await this.cities.findById(booking.cityId).lean();
    if (!city) throw new NotFoundException({ code: 'CITY_NOT_FOUND', message: 'Hotel city not found.' });
    const today = DateTime.now().setZone(city.timezone).startOf('day');
    const checkIn = DateTime.fromJSDate(booking.checkIn, { zone: 'utc' }).startOf('day');
    if (checkIn.toMillis() <= today.toMillis()) throw new ConflictException({ code: 'CANCELLATION_CLOSED', message: 'The reservation can only be cancelled before check-in.' });
    const daysBefore = Math.max(0, Math.floor(checkIn.diff(today, 'days').days));
    const tier = [...booking.policySnapshot.cancellationTiers].filter((item) => item.daysBefore <= daysBefore).sort((a, b) => b.daysBefore - a.daysBefore)[0];
    const refundPercent = tier?.refundPercent ?? 0;
    const refundAmount = roundMoney(booking.total * refundPercent / 100);
    const session = await this.hotelBookings.db.startSession();
    let refundId: Types.ObjectId | undefined;
    try {
      await session.withTransaction(async () => {
        const current = await this.hotelBookings.findOne({ _id: bookingIdObject, userId: owner, status: BookingStatus.CONFIRMED }).session(session).lean();
        if (!current) throw new ConflictException({ code: 'BOOKING_NOT_CANCELLABLE', message: 'Reservation state changed; refresh and try again.' });
        let payment: (Payment & { _id: Types.ObjectId }) | null = null;
        if (refundAmount > 0) {
          payment = await this.payments.findOne({ bookingType: BookingType.HOTEL, bookingId: bookingIdObject, status: PaymentStatus.SUCCEEDED }).sort({ createdAt: -1 }).session(session).lean() as (Payment & { _id: Types.ObjectId }) | null;
          if (!payment) throw new ConflictException({ code: 'SUCCESSFUL_PAYMENT_NOT_FOUND', message: 'The successful payment for this reservation could not be found.' });
          const [refund] = await this.refunds.create([{
            paymentId: payment._id, bookingType: BookingType.HOTEL, bookingId: bookingIdObject, userId: owner,
            amount: refundAmount, currency: 'USD', refundPercent, cancelledBy: CancelledBy.USER, status: RefundStatus.PENDING,
          }], { session });
          refundId = refund._id;
          await this.notifications.notify({ userId: owner, type: NotificationType.REFUND_CREATED, title: 'Refund requested', message: `A $${refundAmount.toFixed(2)} USD refund was requested for your hotel reservation.`, link: { resourceType: 'REFUND', resourceId: refund._id.toString() } }, session);
        }
        const cancellation = { cancelledAt: new Date(), cancelledBy: CancelledBy.USER, daysBefore, refundPercent, refundAmount, refundId };
        await this.hotelBookings.updateOne({ _id: bookingIdObject, status: BookingStatus.CONFIRMED }, { $set: { status: BookingStatus.CANCELLED, cancellation } }, { session });
        await this.roomNights.deleteMany({ bookingId: bookingIdObject, kind: RoomNightKind.BOOKED }, { session });
        await this.notifications.notify({ userId: owner, type: NotificationType.BOOKING_CANCELLED, title: 'Hotel reservation cancelled', message: `Your reservation at ${current.hotelName} has been cancelled. Refund: $${refundAmount.toFixed(2)} USD.`, link: { resourceType: 'HOTEL_BOOKING', resourceId: bookingId } }, session);
      });
    } finally { await session.endSession(); }
    if (refundId) await this.submitStripeRefund(refundId);
    return this.hotelBookings.findOne({ _id: bookingIdObject, userId: owner }).lean();
  }

  async getRefund(userId: string, refundId: string) {
    if (!Types.ObjectId.isValid(refundId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Refund id is invalid.' });
    const refund = await this.refunds.findOne({ _id: new Types.ObjectId(refundId), userId: new Types.ObjectId(userId) }).lean();
    if (!refund) throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Refund not found.' });
    return refund;
  }

  async cancelExpiredPaymentIntents(): Promise<number> {
    const secret = this.config.get('STRIPE_SECRET_KEY', { infer: true });
    if (!secret) return 0;
    const open = await this.payments.find({ status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }).lean();
    let cancelled = 0;
    for (const payment of open) {
      const filter = { _id: payment.bookingId };
      const booking = payment.bookingType === BookingType.HOTEL
        ? await this.hotelBookings.findById(filter._id).select('status expiresAt').lean()
        : await this.flightBookings.findById(filter._id).select('status expiresAt').lean();
      if (booking && booking.status === BookingStatus.PENDING_PAYMENT && booking.expiresAt > new Date()) continue;
      if (!booking || booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED) continue;
      try {
        const response = await fetch(`https://api.stripe.com/v1/payment_intents/${encodeURIComponent(payment.stripePaymentIntentId)}/cancel`, {
          method: 'POST', headers: { Authorization: `Bearer ${secret}` },
        });
        if (!response.ok) continue;
        await this.payments.updateOne({ _id: payment._id, status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, { $set: { status: PaymentStatus.CANCELLED } });
        cancelled += 1;
      } catch (error) {
        this.logger.warn(`Could not cancel expired PaymentIntent ${payment.stripePaymentIntentId}: ${String(error)}`);
      }
    }
    return cancelled;
  }

  private async submitStripeRefund(refundId: Types.ObjectId): Promise<void> {
    const refund = await this.refunds.findById(refundId).lean();
    if (!refund) return;
    const payment = await this.payments.findById(refund.paymentId).lean();
    if (!payment) return;
    const secret = this.config.get('STRIPE_SECRET_KEY', { infer: true });
    if (!secret) {
      await this.refunds.updateOne({ _id: refundId }, { $set: { status: RefundStatus.FAILED, failureMessage: 'Stripe test keys are not configured.' } });
      return;
    }
    const body = new URLSearchParams({ payment_intent: payment.stripePaymentIntentId, amount: String(toMinorUnits(refund.amount)) });
    try {
      const response = await fetch('https://api.stripe.com/v1/refunds', {
        method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': refundId.toString() }, body,
      });
      const result = await response.json() as { id?: string; status?: string; error?: { message?: string } };
      if (!response.ok || !result.id) {
        const message = result.error?.message?.slice(0, 500) ?? 'Stripe rejected the refund.';
        await this.refunds.updateOne({ _id: refundId }, { $set: { status: RefundStatus.FAILED, failureMessage: message } });
        await this.notifications.notify({ userId: refund.userId, type: NotificationType.REFUND_STATUS_CHANGED, title: 'Refund failed', message, link: { resourceType: 'REFUND', resourceId: refundId.toString() } });
      } else {
        const status = result.status === 'succeeded' ? RefundStatus.REFUNDED : RefundStatus.PENDING;
        await this.refunds.updateOne({ _id: refundId }, { $set: { status, stripeRefundId: result.id } });
        if (status === RefundStatus.REFUNDED) await this.notifications.notify({ userId: refund.userId, type: NotificationType.REFUND_STATUS_CHANGED, title: 'Refund completed', message: `Your $${refund.amount.toFixed(2)} USD refund has been completed.`, link: { resourceType: 'REFUND', resourceId: refundId.toString() } });
      }
    } catch {
      await this.refunds.updateOne({ _id: refundId }, { $set: { status: RefundStatus.FAILED, failureMessage: 'Stripe could not be reached.' } });
      await this.notifications.notify({ userId: refund.userId, type: NotificationType.REFUND_STATUS_CHANGED, title: 'Refund failed', message: 'Stripe could not be reached to process your refund.', link: { resourceType: 'REFUND', resourceId: refundId.toString() } });
    }
  }

  async handleWebhook(signature: string | undefined, rawBody: Buffer | undefined) {
    if (!rawBody || !signature || !this.verifyStripeSignature(signature, rawBody)) {
      throw new BadRequestException({ code: 'INVALID_STRIPE_SIGNATURE', message: 'Stripe webhook signature is missing or invalid.' });
    }
    let event: StripeEvent;
    try { event = JSON.parse(rawBody.toString('utf8')) as StripeEvent; }
    catch { throw new BadRequestException({ code: 'INVALID_STRIPE_EVENT', message: 'Stripe event payload is invalid JSON.' }); }
    if (!event.id || !event.type) throw new BadRequestException({ code: 'INVALID_STRIPE_EVENT', message: 'Stripe event payload is invalid.' });
    if (event.type === 'refund.updated') return this.handleRefundWebhook(event);
    const intentId = event.data?.object?.id;
    if (!intentId) return { received: true, ignored: true };
    const payment = await this.payments.findOne({ stripePaymentIntentId: intentId }).lean();
    if (!payment) return { received: true, ignored: true };
    if (await this.webhookEvents.exists({ _id: event.id })) return { received: true, duplicate: true };
    const session = await this.payments.db.startSession();
    let duplicate = false;
    let lateRefundId: Types.ObjectId | undefined;
    try {
      await session.withTransaction(async () => {
        await this.webhookEvents.create([{ _id: event.id, type: event.type, processedAt: new Date() }], { session });
        if (event.type === 'payment_intent.succeeded') {
          if (event.data.object.amount_received !== toMinorUnits(payment.amount) || event.data.object.currency?.toLowerCase() !== 'usd' ||
              event.data.object.metadata?.booking_type !== payment.bookingType || event.data.object.metadata?.booking_id !== payment.bookingId.toString()) {
            throw new BadRequestException({ code: 'STRIPE_PAYMENT_MISMATCH', message: 'Payment amount or booking metadata did not match the stored payment.' });
          }
          await this.payments.updateOne({ _id: payment._id }, { $set: { status: PaymentStatus.SUCCEEDED, succeededAt: new Date(), failureMessage: undefined } }, { session });
          lateRefundId = await this.confirmBooking(payment, session);
        } else if (event.type === 'payment_intent.payment_failed') {
          if (payment.status === PaymentStatus.SUCCEEDED) return;
          await this.payments.updateOne({ _id: payment._id, status: { $ne: PaymentStatus.SUCCEEDED } }, { $set: { status: PaymentStatus.FAILED, failureMessage: event.data.object.last_payment_error?.message?.slice(0, 500) } }, { session });
          await this.notifications.notify({ userId: payment.userId, type: NotificationType.PAYMENT_FAILED, title: 'Payment failed', message: 'Your booking payment failed. Retry before the hold expires.', link: { resourceType: payment.bookingType === BookingType.HOTEL ? 'HOTEL_BOOKING' : 'FLIGHT_BOOKING', resourceId: payment.bookingId.toString() } }, session);
        }
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return { received: true, duplicate: true };
      throw error;
    } finally { await session.endSession(); }
    if (lateRefundId) await this.submitStripeRefund(lateRefundId);
    return { received: true, duplicate };
  }

  private async handleRefundWebhook(event: StripeEvent) {
    const refund = await this.refunds.findOne({ stripeRefundId: event.data.object.id }).lean();
    if (!refund) return { received: true, ignored: true };
    if (await this.webhookEvents.exists({ _id: event.id })) return { received: true, duplicate: true };
    const session = await this.refunds.db.startSession();
    let duplicate = false;
    try {
      await session.withTransaction(async () => {
        await this.webhookEvents.create([{ _id: event.id, type: event.type, processedAt: new Date() }], { session });
        const status = event.data.object.status === 'succeeded' ? RefundStatus.REFUNDED
          : event.data.object.status === 'failed' || event.data.object.status === 'canceled' ? RefundStatus.FAILED : RefundStatus.PENDING;
        const failureMessage = event.data.object.failure_reason?.slice(0, 500);
        await this.refunds.updateOne({ _id: refund._id }, { $set: { status, failureMessage } }, { session });
        await this.notifications.notify({ userId: refund.userId, type: NotificationType.REFUND_STATUS_CHANGED, title: status === RefundStatus.REFUNDED ? 'Refund completed' : status === RefundStatus.FAILED ? 'Refund failed' : 'Refund update', message: status === RefundStatus.REFUNDED ? `Your $${refund.amount.toFixed(2)} USD refund has been completed.` : failureMessage ?? `Your refund status is ${status}.`, link: { resourceType: 'REFUND', resourceId: refund._id.toString() } }, session);
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return { received: true, duplicate: true };
      throw error;
    } finally { await session.endSession(); }
    return { received: true, duplicate };
  }

  private async confirmBooking(payment: Payment & { _id: Types.ObjectId }, session: ClientSession): Promise<Types.ObjectId | undefined> {
    const now = new Date();
    if (payment.bookingType === BookingType.HOTEL) {
      const booking = await this.hotelBookings.findById(payment.bookingId).session(session).lean();
      if (!booking) return;
      if (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED || booking.status === BookingStatus.CANCELLED) return;
      if (booking.status === BookingStatus.EXPIRED || booking.expiresAt <= now) {
        if (booking.status === BookingStatus.PENDING_PAYMENT) {
          await this.hotelBookings.updateOne({ _id: booking._id, status: BookingStatus.PENDING_PAYMENT, expiresAt: { $lte: now } }, { $set: { status: BookingStatus.EXPIRED, expiryReason: ExpiryReason.HOLD_TIMEOUT } }, { session });
          await this.roomNights.deleteMany({ bookingId: booking._id, kind: RoomNightKind.HELD }, { session });
        }
        return this.createLatePaymentRefund(payment, session);
      }
      const reference = this.newReference();
      const result = await this.hotelBookings.updateOne({ _id: booking._id, status: BookingStatus.PENDING_PAYMENT, expiresAt: { $gt: now } }, { $set: { status: BookingStatus.CONFIRMED, reference, confirmedAt: now } }, { session });
      if (!result.modifiedCount) {
        const latest = await this.hotelBookings.findById(booking._id).session(session).lean();
        return latest?.status === BookingStatus.EXPIRED ? this.createLatePaymentRefund(payment, session) : undefined;
      }
      const moved = await this.roomNights.updateMany({ bookingId: booking._id, kind: RoomNightKind.HELD }, { $set: { kind: RoomNightKind.BOOKED }, $unset: { expiresAt: 1 } }, { session });
      if (moved.modifiedCount !== booking.rooms.length * booking.nights) throw new ConflictException({ code: 'HOTEL_INVENTORY_CONFLICT', message: 'Could not confirm all held room nights.' });
      await this.notifications.notify({ userId: booking.userId, type: NotificationType.BOOKING_CONFIRMED, title: 'Hotel booking confirmed', message: `Your hotel reservation at ${booking.hotelName} is confirmed. Reference ${reference}.`, link: { resourceType: 'HOTEL_BOOKING', resourceId: booking._id.toString() } }, session);
      return undefined;
    }
    const booking = await this.flightBookings.findById(payment.bookingId).session(session).lean();
    if (!booking) return;
    if (booking.status === BookingStatus.CONFIRMED || booking.status === BookingStatus.COMPLETED || booking.status === BookingStatus.CANCELLED) return;
    if (booking.status === BookingStatus.EXPIRED || booking.expiresAt <= now) {
      if (booking.status === BookingStatus.PENDING_PAYMENT) {
        await this.flightBookings.updateOne({ _id: booking._id, status: BookingStatus.PENDING_PAYMENT, expiresAt: { $lte: now } }, { $set: { status: BookingStatus.EXPIRED, expiryReason: ExpiryReason.HOLD_TIMEOUT } }, { session });
        for (const segment of booking.segments) await this.inventory.release(segment.flightId.toString(), segment.cabinId.toString(), booking.seatCount, session);
      }
      return this.createLatePaymentRefund(payment, session);
    }
    const reference = this.newReference();
    const result = await this.flightBookings.updateOne({ _id: booking._id, status: BookingStatus.PENDING_PAYMENT, expiresAt: { $gt: now } }, { $set: { status: BookingStatus.CONFIRMED, reference, confirmedAt: now } }, { session });
    if (!result.modifiedCount) {
      const latest = await this.flightBookings.findById(booking._id).session(session).lean();
      return latest?.status === BookingStatus.EXPIRED ? this.createLatePaymentRefund(payment, session) : undefined;
    }
    for (const segment of booking.segments) await this.inventory.confirm(segment.flightId.toString(), segment.cabinId.toString(), booking.seatCount, session);
    await this.notifications.notify({ userId: booking.userId, type: NotificationType.BOOKING_CONFIRMED, title: 'Flight booking confirmed', message: `Your flight booking ${reference} is confirmed.`, link: { resourceType: 'FLIGHT_BOOKING', resourceId: booking._id.toString() } }, session);
    return undefined;
  }

  private async createLatePaymentRefund(payment: Payment & { _id: Types.ObjectId }, session: ClientSession): Promise<Types.ObjectId | undefined> {
    const existing = await this.refunds.findOne({ paymentId: payment._id }).session(session).lean();
    if (existing) return existing.status === RefundStatus.PENDING ? existing._id : undefined;
    const [refund] = await this.refunds.create([{
      paymentId: payment._id, bookingType: payment.bookingType, bookingId: payment.bookingId, userId: payment.userId,
      amount: payment.amount, currency: payment.currency, refundPercent: 100, cancelledBy: CancelledBy.PROVIDER, status: RefundStatus.PENDING,
    }], { session });
    await this.notifications.notify({ userId: payment.userId, type: NotificationType.REFUND_CREATED, title: 'Late payment refund', message: 'Your payment arrived after the booking hold expired. The booking was not confirmed and a full refund was requested.', link: { resourceType: 'REFUND', resourceId: refund._id.toString() } }, session);
    return refund._id;
  }

  private verifyStripeSignature(signature: string, rawBody: Buffer): boolean {
    const secret = this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    if (!secret) return false;
    const parts = signature.split(',').map((part) => part.split('='));
    const timestamp = parts.find(([key]) => key === 't')?.[1];
    const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
    if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
    const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody.toString('utf8')}`).digest();
    return signatures.some((candidate) => {
      if (!/^[a-f0-9]{64}$/i.test(candidate)) return false;
      const actual = Buffer.from(candidate, 'hex');
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    });
  }

  private newReference(): string { return `BK-${randomBytes(4).toString('hex').toUpperCase()}`; }

  private async startPayment(userId: string, type: BookingType, bookingId: string, paymentMethodId: string, attempt: number) {
    const booking = await this.findOwned(type, bookingId, userId);
    if (booking.status !== BookingStatus.PENDING_PAYMENT || booking.expiresAt <= new Date()) {
      throw new ConflictException({ code: 'BOOKING_NOT_PAYABLE', message: 'Booking is not within its active payment hold.' });
    }
    if (!booking.policyAcceptance) throw new ConflictException({ code: 'POLICIES_NOT_ACCEPTED', message: 'Accept the booking policies before payment.' });
    const amount = type === BookingType.HOTEL ? (booking as HotelBooking).total : (booking as FlightBooking).pricing.total;
    const currency = type === BookingType.HOTEL ? (booking as HotelBooking).currency : (booking as FlightBooking).pricing.currency;
    if (currency !== 'USD' || amount < 0.5) throw new BadRequestException({ code: 'INVALID_PAYMENT_AMOUNT', message: 'Stripe payments require a USD amount of at least $0.50.' });
    const intent = await this.createStripeIntent(amount, type, bookingId, paymentMethodId);
    const failed = intent.status === 'requires_payment_method' || Boolean(intent.last_payment_error);
    const [payment] = await this.payments.create([{
      bookingType: type, bookingId: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId), amount, currency,
      stripePaymentIntentId: intent.id, status: failed ? PaymentStatus.FAILED : PaymentStatus.PENDING, attempt,
      failureMessage: intent.last_payment_error?.message?.slice(0, 500),
    }]);
    return { id: payment._id.toString(), stripePaymentIntentId: intent.id, status: payment.status, amount, currency, attempt, clientSecret: intent.client_secret };
  }

  private async createStripeIntent(amount: number, type: BookingType, bookingId: string, paymentMethodId: string): Promise<StripePaymentIntent> {
    const secret = this.config.get('STRIPE_SECRET_KEY', { infer: true });
    if (!secret) throw new ServiceUnavailableException({ code: 'STRIPE_NOT_CONFIGURED', message: 'Stripe test keys are not configured.' });
    const body = new URLSearchParams({
      amount: String(toMinorUnits(amount)), currency: 'usd', payment_method: paymentMethodId, confirm: 'true',
      'metadata[booking_type]': type, 'metadata[booking_id]': bookingId,
    });
    let response: Response;
    try {
      response = await fetch('https://api.stripe.com/v1/payment_intents', {
        method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body,
      });
    } catch {
      throw new ServiceUnavailableException({ code: 'STRIPE_UNAVAILABLE', message: 'Stripe could not be reached.' });
    }
    const result = await response.json() as StripePaymentIntent & { error?: { message?: string; payment_intent?: StripePaymentIntent } };
    const intent = result.error?.payment_intent ?? result;
    if (!intent.id) throw new ServiceUnavailableException({ code: 'STRIPE_ERROR', message: result.error?.message ?? 'Stripe could not create the payment.' });
    return intent;
  }

  async policies(type: BookingType, bookingId: string, userId: string) {
    const booking = await this.findOwned(type, bookingId, userId);
    return { bookingType: type, bookingId, policies: this.policySnapshot(type, booking) };
  }

  async acceptPolicies(type: BookingType, bookingId: string, userId: string, dto: AcceptPoliciesDto) {
    if (!dto.accepted) throw new BadRequestException({ code: 'POLICY_ACCEPTANCE_REQUIRED', message: 'You must accept the booking policies before payment.' });
    const booking = await this.findOwned(type, bookingId, userId);
    if (booking.status !== BookingStatus.PENDING_PAYMENT || booking.expiresAt <= new Date()) {
      throw new ConflictException({ code: 'BOOKING_NOT_PAYABLE', message: 'Policies can only be accepted for an active Pending Payment booking.' });
    }
    const policySnapshot = this.policySnapshot(type, booking);
    const filter = { _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId), status: BookingStatus.PENDING_PAYMENT, expiresAt: { $gt: new Date() } };
    const update = { $set: { policyAcceptance: { acceptedAt: new Date(), policySnapshot } } };
    if (type === BookingType.HOTEL) await this.hotelBookings.updateOne(filter, update);
    else await this.flightBookings.updateOne(filter, update);
    return { bookingType: type, bookingId, acceptedAt: new Date(), policySnapshot };
  }

  private async findOwned(type: BookingType, bookingId: string, userId: string): Promise<FlightBooking | HotelBooking> {
    if (!Types.ObjectId.isValid(bookingId)) throw new BadRequestException({ code: 'INVALID_ID', message: 'Booking id is invalid.' });
    const filter = { _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) };
    const booking = type === BookingType.HOTEL
      ? await this.hotelBookings.findOne(filter).lean()
      : await this.flightBookings.findOne(filter).lean();
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' });
    return booking as FlightBooking | HotelBooking;
  }

  private policySnapshot(type: BookingType, booking: FlightBooking | HotelBooking): Record<string, unknown> {
    if (type === BookingType.HOTEL) {
      const hotel = booking as HotelBooking;
      return { cancellationTiers: hotel.policySnapshot.cancellationTiers, checkInTime: hotel.policySnapshot.checkInTime, checkOutTime: hotel.policySnapshot.checkOutTime };
    }
    const flight = booking as FlightBooking;
    return { cancellationTiers: flight.policySnapshot.cancellationTiers, baggagePolicy: flight.policySnapshot.baggagePolicy };
  }
}
