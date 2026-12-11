import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { HOLD_MINUTES, DEFAULT_PAGE_SIZE } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import {
  BookingType,
  BookingStatus,
  CancelledBy,
  ExpiryReason,
  FlightStatus,
  PassengerType,
  ProviderType,
  TripType,
} from '../common/enums';
import type { AuthUser } from '../common/auth/auth-user';
import { assertModeratorAssignment } from '../accounts/access';
import { parseSort } from '../common/pagination';
import { isValidTimeZone, utcToLocal } from '../common/time';
import { CabinInventoryService } from '../flights/cabin-inventory.service';
import { Airline } from '../flights/schemas/airline.schema';
import { Flight } from '../flights/schemas/flight.schema';
import { PaymentsService } from '../payments/payments.service';
import { Payment } from '../payments/schemas/payment.schema';
import { Refund } from '../payments/schemas/refund.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { Airport } from '../reference-data/schemas/airport.schema';
import {
  FlightBookingDetailDto,
  FlightBookingCancellationResponseDto,
  FlightBookingHoldResponseDto,
  FlightBookingListItemDto,
  FlightBookingListQueryDto,
  CompleteFlightBookingDto,
  HoldFlightBookingDto,
  CancelFlightBookingDto,
} from './dto/flight-booking.dto';
import {
  FlightModeratorBookingItemDto,
  FlightModeratorBookingListQueryDto,
  FlightModeratorBookingsResponseDto,
} from './dto/flight-moderator-booking.dto';
import {
  BookingGroup,
  validatePassengerDetails,
  assertBookingTransition,
  calculateFlightPricing,
  groupFlightBooking,
  validatePassengerCounts,
  validateRoundTripSegments,
  calculateRefund,
} from './rules';
import { FlightBooking, FlightBookingDocument, SegmentDirection } from './schemas/flight-booking.schema';
import { createFlightTicketPdf } from './flight-ticket-pdf';

type BookingRead = FlightBooking & { _id: Types.ObjectId };
type PayableBooking = Pick<FlightBooking, 'status' | 'expiresAt'>;
type AirportTimezones = Map<string, string>;

export interface ProviderFlightCancellationEffects {
  expiredBookingIds: string[];
  cancelledBookingIds: string[];
  passengerUserIds: string[];
  refundIds: string[];
}

const MAX_TRANSACTION_ATTEMPTS = 3;

@Injectable()
export class FlightBookingsService {
  private readonly logger = new Logger(FlightBookingsService.name);

  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBookingDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<Payment>,
    @InjectModel(Refund.name) private readonly refundModel: Model<Refund>,
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
    private readonly inventory: CabinInventoryService,
    @Inject(forwardRef(() => PaymentsService)) private readonly payments: PaymentsService,
    private readonly notifications: NotificationsService,
  ) {}

  async hold(userId: string, dto: HoldFlightBookingDto): Promise<FlightBookingHoldResponseDto> {
    const expectedSegments = dto.tripType === TripType.ROUND_TRIP ? 2 : 1;
    if (dto.segments.length !== expectedSegments) {
      throw new BadRequestException({
        code: 'INVALID_SEGMENTS',
        message: `${dto.tripType} requires exactly ${expectedSegments} segment(s)`,
      });
    }

    validatePassengerCounts(dto.passengerCounts);
    const prepared: Array<{
      direction: SegmentDirection;
      flight: Flight & { _id: Types.ObjectId };
      airline: Airline;
      cabin: Flight['cabins'][number];
    }> = [];
    for (const [index, requested] of dto.segments.entries()) {
      const flight = await this.flightModel.findById(requested.flightId).lean();
      if (!flight) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
      if (flight.status !== FlightStatus.SCHEDULED || flight.departureAt <= new Date()) {
        throw new ConflictException({ code: 'FLIGHT_NOT_BOOKABLE', message: 'Flight is not bookable' });
      }

      const airline = await this.airlineModel.findById(flight.airlineId).lean();
      if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
      if (!airline.isActive) {
        throw new ConflictException({ code: 'AIRLINE_INACTIVE', message: 'This airline is deactivated' });
      }

      const cabin = flight.cabins.find((candidate) => String(candidate._id) === requested.cabinId);
      if (!cabin) throw new NotFoundException({ code: 'CABIN_NOT_FOUND', message: 'Cabin not found' });
      if (requested.cabinClass !== undefined && requested.cabinClass !== cabin.cabinClass) {
        throw new BadRequestException({
          code: 'CABIN_CLASS_MISMATCH',
          message: 'cabinClass does not match the selected cabin',
        });
      }

      prepared.push({
        direction: index === 0 ? SegmentDirection.OUTBOUND : SegmentDirection.RETURN,
        flight,
        airline,
        cabin,
      });
    }

    if (dto.tripType === TripType.ROUND_TRIP) {
      validateRoundTripSegments(
        {
          flightId: String(prepared[0].flight._id),
          departureAirport: prepared[0].flight.departureAirport,
          arrivalAirport: prepared[0].flight.arrivalAirport,
          departureAt: prepared[0].flight.departureAt,
          arrivalAt: prepared[0].flight.arrivalAt,
        },
        {
          flightId: String(prepared[1].flight._id),
          departureAirport: prepared[1].flight.departureAirport,
          arrivalAirport: prepared[1].flight.arrivalAirport,
          departureAt: prepared[1].flight.departureAt,
          arrivalAt: prepared[1].flight.arrivalAt,
        },
      );
    }

    const seatCount = dto.passengerCounts.adults + dto.passengerCounts.children;
    const pricingPassengers = [
      ...Array.from({ length: dto.passengerCounts.adults }, () => ({ type: PassengerType.ADULT, extraBags: 0 })),
      ...Array.from({ length: dto.passengerCounts.children }, () => ({ type: PassengerType.CHILD, extraBags: 0 })),
      ...Array.from({ length: dto.passengerCounts.infants }, () => ({ type: PassengerType.INFANT, extraBags: 0 })),
    ];
    const pricing = calculateFlightPricing(
      prepared.map(({ cabin }) => ({ unitFare: cabin.price })),
      pricingPassengers,
      prepared[0].airline.baggagePolicy?.extraBagPrice ?? 0,
    );
    const now = new Date();
    const bookingData = {
      userId: new Types.ObjectId(userId),
      status: BookingStatus.PENDING_PAYMENT,
      tripType: dto.tripType,
      segments: prepared.map(({ direction, flight, cabin }) => ({
        direction,
        flightId: flight._id,
        cabinId: cabin._id,
        cabinClass: cabin.cabinClass,
        airlineId: flight.airlineId,
        flightNumber: flight.flightNumber,
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
        departureAt: flight.departureAt,
        arrivalAt: flight.arrivalAt,
        unitFare: cabin.price,
        freeBags: cabin.freeBags,
        maxBagKg: cabin.maxBagKg,
      })),
      passengerCounts: dto.passengerCounts,
      seatCount,
      passengers: [],
      pricing,
      policySnapshot: {
        cancellationTiers: prepared[0].airline.cancellationPolicy?.tiers ?? [],
        baggagePolicy: prepared[0].airline.baggagePolicy,
      },
      expiresAt: new Date(now.getTime() + HOLD_MINUTES * 60_000),
      firstDepartureAt: prepared[0].flight.departureAt,
      lastArrivalAt: prepared[prepared.length - 1].flight.arrivalAt,
    };
    const timezones = await this.getAirportTimezones(bookingData.segments);

    const booking = await this.withTransaction(async (session) => {
      for (const segment of prepared) {
        await this.inventory.hold(String(segment.flight._id), String(segment.cabin._id), seatCount, session);
      }
      const [created] = await this.bookingModel.create([bookingData], { session });
      return created;
    });

    return this.toHoldResponse(booking, timezones);
  }

  async addPassengers(userId: string, dto: CompleteFlightBookingDto): Promise<FlightBookingDetailDto> {
    const bookingId = dto.bookingId;
    const booking = await this.bookingModel
      .findOne({ _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) })
      .exec();
    if (!booking) {
      throw new NotFoundException({ code: 'FLIGHT_BOOKING_NOT_FOUND', message: 'Flight booking not found' });
    }

    const now = new Date();
    if (booking.status === BookingStatus.PENDING_PAYMENT && booking.expiresAt.getTime() <= now.getTime()) {
      await this.expireIfStale(bookingId, now);
      throw new ConflictException({ code: 'HOLD_EXPIRED', message: 'The payment hold has expired' });
    }
    this.assertPayable(booking, now);

    const outbound = booking.segments[0];
    const flight = await this.flightModel.findById(outbound.flightId).lean();
    if (!flight) {
      throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
    }

    const passengers = dto.passengers.map((passenger) => ({
      type: passenger.type,
      fullName: passenger.fullName,
      dateOfBirth: new Date(passenger.dateOfBirth),
      documentNumber: passenger.documentNumber,
      extraBags: passenger.extraBags ?? [],
    }));
    validatePassengerDetails(
      passengers,
      booking.passengerCounts,
      flight.departureLocalDate,
      booking.segments.map((segment) => segment.maxBagKg),
      booking.policySnapshot.baggagePolicy?.maxExtraBags ?? 0,
      now,
    );

    const pricing = calculateFlightPricing(
      booking.segments.map((segment) => ({ unitFare: segment.unitFare })),
      passengers.map((passenger) => ({ type: passenger.type, extraBags: passenger.extraBags.length })),
      booking.policySnapshot.baggagePolicy?.extraBagPrice ?? 0,
    );

    const updated = await this.bookingModel.updateOne(
      {
        _id: new Types.ObjectId(bookingId),
        userId: new Types.ObjectId(userId),
        status: BookingStatus.PENDING_PAYMENT,
        expiresAt: { $gt: now },
      },
      { $set: { passengers, pricing } },
    );
    if (updated.matchedCount !== 1) {
      throw new ConflictException({ code: 'HOLD_EXPIRED', message: 'The payment hold has expired' });
    }

    return this.getForUser(userId, bookingId);
  }

  assertPayable(booking: PayableBooking, now = new Date()): void {
    if (
      booking.status === BookingStatus.EXPIRED ||
      (booking.status === BookingStatus.PENDING_PAYMENT && booking.expiresAt.getTime() <= now.getTime())
    ) {
      throw new ConflictException({ code: 'HOLD_EXPIRED', message: 'The payment hold has expired' });
    }
    if (booking.status !== BookingStatus.PENDING_PAYMENT) {
      throw new ConflictException({ code: 'BOOKING_NOT_PAYABLE', message: 'Booking is not payable' });
    }
  }

  async expireIfStale(bookingId: string, now = new Date()): Promise<boolean> {
    return this.withTransaction(async (session) => {
      assertBookingTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.EXPIRED);
      const update = await this.bookingModel.updateOne(
        {
          _id: bookingId,
          status: BookingStatus.PENDING_PAYMENT,
          expiresAt: { $lte: now },
        },
        { $set: { status: BookingStatus.EXPIRED, expiryReason: ExpiryReason.HOLD_TIMEOUT } },
        { session },
      );
      if (update.modifiedCount !== 1) return false;

      const booking = await this.bookingModel.findById(bookingId).session(session).lean();
      if (!booking) {
        throw new ConflictException({
          code: 'BOOKING_EXPIRY_READ_FAILED',
          message: 'Expired booking could not be read',
        });
      }

      for (const segment of booking.segments) {
        await this.inventory.release(String(segment.flightId), String(segment.cabinId), booking.seatCount, session);
      }
      return true;
    });
  }

  async expireExpiredHolds(now = new Date()): Promise<number> {
    const stale = await this.bookingModel
      .find({ status: BookingStatus.PENDING_PAYMENT, expiresAt: { $lte: now } }, { _id: 1 })
      .lean();
    let expired = 0;
    for (const booking of stale) {
      if (await this.expireIfStale(String(booking._id), now)) expired += 1;
    }
    return expired;
  }

  async completeFinishedBookings(now = new Date()): Promise<number> {
    assertBookingTransition(BookingStatus.CONFIRMED, BookingStatus.COMPLETED);
    const update = await this.bookingModel.updateMany(
      { status: BookingStatus.CONFIRMED, lastArrivalAt: { $lte: now } },
      { $set: { status: BookingStatus.COMPLETED, completedAt: now } },
    );
    return update.modifiedCount;
  }

  async listForUser(userId: string, query: FlightBookingListQueryDto): Promise<Paginated<FlightBookingListItemDto>> {
    await this.expireStaleForUser(userId);
    const sort = parseSort(query.sort, {
      allowedSort: ['firstDepartureAt', 'createdAt', 'status'],
      defaultSort: '-firstDepartureAt',
    });
    const bookings = (await this.bookingModel
      .find(
        { userId: new Types.ObjectId(userId) },
        {
          'segments.flightId': 1,
          'segments.flightNumber': 1,
          'segments.direction': 1,
          'segments.departureAirport': 1,
          'segments.arrivalAirport': 1,
          'segments.departureAt': 1,
          'segments.arrivalAt': 1,
          'segments.cabinClass': 1,
          reference: 1,
          status: 1,
          tripType: 1,
          passengerCounts: 1,
          pricing: 1,
          firstDepartureAt: 1,
          expiresAt: 1,
        },
      )
      .sort(sort)
      .lean<BookingRead[]>()
      .exec()) as BookingRead[];
    const timezones = await this.getAirportTimezones(bookings.flatMap((booking) => booking.segments));

    const now = new Date();
    const eligible = bookings
      .map((booking) => ({ booking, group: this.resolveGroup(booking, query.group, query.status, now) }))
      .filter((entry): entry is { booking: BookingRead; group: BookingGroup | 'EXPIRED' } => entry.group !== null);
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const start = (page - 1) * limit;

    return {
      items: eligible
        .slice(start, start + limit)
        .map(({ booking, group }) => this.toListItem(booking, group, timezones)),
      page,
      limit,
      total: eligible.length,
      totalPages: Math.ceil(eligible.length / limit),
    };
  }

  async getForUser(userId: string, bookingId: string): Promise<FlightBookingDetailDto> {
    let booking = (await this.bookingModel
      .findOne(
        { _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) },
        { __v: 0, 'passengers.documentNumber': 0 },
      )
      .lean<BookingRead>()
      .exec()) as BookingRead | null;
    if (!booking) {
      throw new NotFoundException({ code: 'FLIGHT_BOOKING_NOT_FOUND', message: 'Flight booking not found' });
    }
    if (booking.status === BookingStatus.PENDING_PAYMENT && booking.expiresAt <= new Date()) {
      await this.expireIfStale(bookingId);
      booking = (await this.bookingModel
        .findOne(
          { _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) },
          { __v: 0, 'passengers.documentNumber': 0 },
        )
        .lean<BookingRead>()
        .exec()) as BookingRead;
    }

    const group = this.resolveGroup(booking, undefined, undefined, new Date()) ?? 'EXPIRED';
    const timezones = await this.getAirportTimezones(booking.segments);
    const [payment, refund] = await Promise.all([
      this.paymentModel
        .findOne({ bookingType: BookingType.FLIGHT, bookingId: booking._id })
        .select('_id status amount currency succeededAt')
        .sort({ attempt: -1, createdAt: -1 })
        .lean()
        .exec(),
      this.refundModel
        .findOne({ bookingType: BookingType.FLIGHT, bookingId: booking._id })
        .select('_id status amount refundPercent failureMessage')
        .sort({ createdAt: -1, _id: -1 })
        .lean()
        .exec(),
    ]);
    return {
      ...this.toListItem(booking, group, timezones),
      passengerCounts: booking.passengerCounts,
      passengers: booking.passengers.map((passenger) => ({
        type: passenger.type,
        fullName: passenger.fullName,
        dateOfBirth: passenger.dateOfBirth,
        extraBags: passenger.extraBags ?? [],
      })),
      expiresAt: booking.expiresAt,
      confirmedAt: booking.confirmedAt,
      completedAt: booking.completedAt,
      pricing: booking.pricing,
      payment: payment
        ? {
            id: payment._id.toString(),
            status: payment.status,
            amount: payment.amount,
            currency: payment.currency,
            succeededAt: payment.succeededAt ?? null,
          }
        : null,
      refund: refund
        ? {
            id: refund._id.toString(),
            status: refund.status,
            amount: refund.amount,
            refundPercent: refund.refundPercent,
            ...(refund.failureMessage ? { failureMessage: refund.failureMessage } : {}),
          }
        : null,
    };
  }

  async getETicketForUser(userId: string, bookingId: string): Promise<{ filename: string; content: Buffer }> {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException({ code: 'INVALID_ID', message: 'Flight booking id is invalid.' });
    }
    const booking = (await this.bookingModel
      .findOne({ _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(userId) })
      .lean<BookingRead>()
      .exec()) as BookingRead | null;
    if (!booking) {
      throw new NotFoundException({ code: 'FLIGHT_BOOKING_NOT_FOUND', message: 'Flight booking not found.' });
    }
    if (booking.status !== BookingStatus.CONFIRMED && booking.status !== BookingStatus.COMPLETED) {
      throw new ConflictException({
        code: 'ETICKET_NOT_AVAILABLE',
        message: 'An e-ticket is available only for confirmed or completed bookings.',
      });
    }
    if (!booking.reference) {
      throw new ConflictException({
        code: 'BOOKING_REFERENCE_MISSING',
        message: 'The confirmed booking has no reference.',
      });
    }

    const timezones = await this.getAirportTimezones(booking.segments);
    const lines = [
      'FLIGHT E-TICKET',
      `Booking reference: ${booking.reference}`,
      `Status: ${booking.status}`,
      `Trip type: ${booking.tripType}`,
      `Issued at (UTC): ${new Date().toISOString()}`,
      '',
      'FLIGHT SEGMENTS',
    ];
    for (const [index, segment] of booking.segments.entries()) {
      lines.push(
        `${index + 1}. ${segment.direction} - ${segment.flightNumber} - ${segment.cabinClass}`,
        `   Route: ${segment.departureAirport} to ${segment.arrivalAirport}`,
        `   Departure local: ${this.localTime(segment.departureAt, segment.departureAirport, timezones) ?? 'unavailable'} (${segment.departureAirport})`,
        `   Departure UTC: ${segment.departureAt.toISOString()}`,
        `   Arrival local: ${this.localTime(segment.arrivalAt, segment.arrivalAirport, timezones) ?? 'unavailable'} (${segment.arrivalAirport})`,
        `   Arrival UTC: ${segment.arrivalAt.toISOString()}`,
        `   Seats: ${booking.seatCount}`,
        '',
      );
    }
    lines.push('PASSENGERS');
    for (const passenger of booking.passengers) {
      const bags = passenger.extraBags?.length
        ? passenger.extraBags.map((bag) => `${bag.weightKg} kg`).join(', ')
        : 'none';
      lines.push(`${passenger.fullName} (${passenger.type}) - extra bags: ${bags}`);
    }
    lines.push(
      '',
      `Total: ${booking.pricing.total.toFixed(2)} ${booking.pricing.currency}`,
      `Fare: ${booking.pricing.fareTotal.toFixed(2)} ${booking.pricing.currency}`,
      `Baggage: ${booking.pricing.baggageTotal.toFixed(2)} ${booking.pricing.currency}`,
      '',
      'Passenger document numbers are intentionally omitted from this ticket.',
    );
    return {
      filename: `flight-${booking.reference}.pdf`,
      content: createFlightTicketPdf(lines),
    };
  }

  async cancelForUser(
    userId: string,
    bookingId: string,
    dto: CancelFlightBookingDto,
  ): Promise<FlightBookingCancellationResponseDto> {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException({ code: 'INVALID_ID', message: 'Flight booking id is invalid.' });
    }
    const result = await this.withTransaction(async (session) => {
      const ownerId = new Types.ObjectId(userId);
      const booking = (await this.bookingModel
        .findOne({ _id: new Types.ObjectId(bookingId), userId: ownerId })
        .session(session)
        .lean<BookingRead>()
        .exec()) as BookingRead | null;
      if (!booking) {
        throw new NotFoundException({ code: 'FLIGHT_BOOKING_NOT_FOUND', message: 'Flight booking not found.' });
      }
      if (booking.status !== BookingStatus.CONFIRMED) {
        throw new ConflictException({
          code: 'BOOKING_NOT_CANCELLABLE',
          message: 'Only confirmed flight bookings can be cancelled.',
        });
      }

      const now = new Date();
      if (booking.firstDepartureAt <= now) {
        throw new ConflictException({
          code: 'CANCELLATION_AFTER_DEPARTURE',
          message: 'A flight booking cannot be cancelled after departure.',
        });
      }
      const refund = calculateRefund(
        booking.pricing.total,
        booking.policySnapshot.cancellationTiers ?? [],
        booking.firstDepartureAt,
        now,
        CancelledBy.USER,
      );
      if (!dto.confirm) {
        return {
          bookingId,
          status: booking.status,
          confirmationRequired: true,
          refundPercent: refund.refundPercent,
          refundAmount: refund.refundAmount,
          currency: booking.pricing.currency,
          daysBefore: refund.daysBefore,
        };
      }
      if (dto.expectedRefundAmount !== refund.refundAmount || dto.expectedRefundPercent !== refund.refundPercent) {
        throw new ConflictException({
          code: 'REFUND_QUOTE_CHANGED',
          message: 'The refund quote changed. Review the current amount and confirm again.',
          refundPercent: refund.refundPercent,
          refundAmount: refund.refundAmount,
          currency: booking.pricing.currency,
          daysBefore: refund.daysBefore,
        });
      }

      assertBookingTransition(BookingStatus.CONFIRMED, BookingStatus.CANCELLED);
      const cancellation = {
        cancelledAt: now,
        cancelledBy: CancelledBy.USER,
        daysBefore: refund.daysBefore,
        refundPercent: refund.refundPercent,
        refundAmount: refund.refundAmount,
      };
      const update = await this.bookingModel.updateOne(
        {
          _id: booking._id,
          userId: ownerId,
          status: BookingStatus.CONFIRMED,
          firstDepartureAt: { $gt: now },
        },
        { $set: { status: BookingStatus.CANCELLED, cancellation } },
        { session },
      );
      if (update.modifiedCount !== 1) {
        throw new ConflictException({
          code: 'BOOKING_NOT_CANCELLABLE',
          message: 'The booking changed or its departure has passed.',
        });
      }

      for (const segment of booking.segments) {
        await this.inventory.cancelBooked(
          String(segment.flightId),
          String(segment.cabinId),
          booking.seatCount,
          session,
        );
      }
      const refundId = await this.payments.createFlightCancellationRefund(
        {
          bookingId,
          userId,
          refundAmount: refund.refundAmount,
          refundPercent: refund.refundPercent,
          cancelledBy: CancelledBy.USER,
        },
        session,
      );
      if (refundId) {
        await this.bookingModel.updateOne(
          { _id: booking._id, status: BookingStatus.CANCELLED },
          { $set: { 'cancellation.refundId': new Types.ObjectId(refundId) } },
          { session },
        );
      }
      return {
        bookingId,
        status: BookingStatus.CANCELLED,
        confirmationRequired: false,
        refundPercent: refund.refundPercent,
        refundAmount: refund.refundAmount,
        currency: booking.pricing.currency,
        daysBefore: refund.daysBefore,
        refundId,
      };
    });

    if (result.refundId) await this.payments.processCancellationRefund(result.refundId);
    if (result.status === BookingStatus.CANCELLED && result.refundPercent === 0) {
      await this.notifications.notify({
        userId,
        type: NotificationType.BOOKING_CANCELLED,
        title: 'Flight booking cancelled without a refund',
        message: 'Your flight booking was cancelled. This cancellation is not eligible for a refund.',
        link: { resourceType: 'FLIGHT_BOOKING', resourceId: bookingId },
      });
    }
    return result;
  }

  /**
   * Member 3 calls this inside the transaction that cancels a scheduled flight.
   * It changes whole bookings and inventory; the caller sends FLIGHT_CANCELLED
   * notifications and submits the returned refunds after its transaction commits.
   */
  async cancelBookingsForFlight(
    flightId: string,
    session: ClientSession,
    now = new Date(),
  ): Promise<ProviderFlightCancellationEffects> {
    if (!Types.ObjectId.isValid(flightId)) {
      throw new BadRequestException({ code: 'INVALID_ID', message: 'Flight id is invalid.' });
    }
    const bookings = (await this.bookingModel
      .find({
        'segments.flightId': new Types.ObjectId(flightId),
        status: { $in: [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED] },
      })
      .session(session)
      .lean<BookingRead[]>()
      .exec()) as BookingRead[];

    const effects: ProviderFlightCancellationEffects = {
      expiredBookingIds: [],
      cancelledBookingIds: [],
      passengerUserIds: [],
      refundIds: [],
    };
    const notifiedUsers = new Set<string>();

    for (const booking of bookings) {
      if (booking.status === BookingStatus.PENDING_PAYMENT) {
        assertBookingTransition(BookingStatus.PENDING_PAYMENT, BookingStatus.EXPIRED);
        const update = await this.bookingModel.updateOne(
          { _id: booking._id, status: BookingStatus.PENDING_PAYMENT },
          { $set: { status: BookingStatus.EXPIRED, expiryReason: ExpiryReason.FLIGHT_CANCELLED } },
          { session },
        );
        if (update.modifiedCount !== 1) continue;
        for (const segment of booking.segments) {
          await this.inventory.release(String(segment.flightId), String(segment.cabinId), booking.seatCount, session);
        }
        effects.expiredBookingIds.push(booking._id.toString());
      } else {
        assertBookingTransition(BookingStatus.CONFIRMED, BookingStatus.CANCELLED);
        const refund = calculateRefund(
          booking.pricing.total,
          booking.policySnapshot.cancellationTiers ?? [],
          booking.firstDepartureAt,
          now,
          CancelledBy.PROVIDER,
        );
        const update = await this.bookingModel.updateOne(
          { _id: booking._id, status: BookingStatus.CONFIRMED },
          {
            $set: {
              status: BookingStatus.CANCELLED,
              cancellation: {
                cancelledAt: now,
                cancelledBy: CancelledBy.PROVIDER,
                refundPercent: refund.refundPercent,
                refundAmount: refund.refundAmount,
              },
            },
          },
          { session },
        );
        if (update.modifiedCount !== 1) continue;
        for (const segment of booking.segments) {
          await this.inventory.cancelBooked(
            String(segment.flightId),
            String(segment.cabinId),
            booking.seatCount,
            session,
          );
        }
        const refundId = await this.payments.createFlightCancellationRefund(
          {
            bookingId: booking._id.toString(),
            userId: booking.userId.toString(),
            refundAmount: refund.refundAmount,
            refundPercent: refund.refundPercent,
            cancelledBy: CancelledBy.PROVIDER,
          },
          session,
        );
        if (refundId) {
          await this.bookingModel.updateOne(
            { _id: booking._id, status: BookingStatus.CANCELLED },
            { $set: { 'cancellation.refundId': new Types.ObjectId(refundId) } },
            { session },
          );
          effects.refundIds.push(refundId);
        }
        effects.cancelledBookingIds.push(booking._id.toString());
      }
      const passengerUserId = booking.userId.toString();
      if (!notifiedUsers.has(passengerUserId)) {
        notifiedUsers.add(passengerUserId);
        effects.passengerUserIds.push(passengerUserId);
      }
    }
    return effects;
  }

  /** Call with refundIds returned by cancelBookingsForFlight, after Member 3 commits its transaction. */
  async processProviderCancellationRefunds(refundIds: string[]): Promise<void> {
    for (const refundId of refundIds) await this.payments.processCancellationRefund(refundId);
  }

  private async expireStaleForUser(userId: string): Promise<void> {
    const stale = await this.bookingModel
      .find(
        {
          userId: new Types.ObjectId(userId),
          status: BookingStatus.PENDING_PAYMENT,
          expiresAt: { $lte: new Date() },
        },
        { _id: 1 },
      )
      .lean();
    for (const booking of stale) await this.expireIfStale(String(booking._id));
  }

  private resolveGroup(
    booking: BookingRead,
    requested: FlightBookingListQueryDto['group'] | undefined,
    requestedStatus: FlightBookingListQueryDto['status'] | undefined,
    now: Date,
  ): BookingGroup | 'EXPIRED' | null {
    if (requestedStatus === BookingStatus.EXPIRED) {
      return booking.status === BookingStatus.EXPIRED ? 'EXPIRED' : null;
    }
    const group = groupFlightBooking(booking, now);
    return requested ? (group === requested ? group : null) : group;
  }

  async listForFlight(
    user: AuthUser,
    flightId: string,
    query: FlightModeratorBookingListQueryDto,
  ): Promise<FlightModeratorBookingsResponseDto> {
    const flight = await this.getModeratorFlight(user, flightId);
    const filter = {
      segments: { $elemMatch: { flightId: new Types.ObjectId(flightId) } },
      status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED] },
    };
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const sort = parseSort(query.sort, {
      allowedSort: ['createdAt', 'status', 'reference'],
      defaultSort: '-createdAt',
    });
    const [bookings, total] = await Promise.all([
      this.bookingModel
        .find(filter, {
          reference: 1,
          'passengers.fullName': 1,
          'passengers.type': 1,
          segments: 1,
          seatCount: 1,
          status: 1,
          createdAt: 1,
        })
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<BookingRead[]>()
        .exec(),
      this.bookingModel.countDocuments(filter).exec(),
    ]);

    return {
      items: bookings.map((booking) => this.toModeratorBookingItem(booking, flightId)),
      seatsRemaining: flight.cabins.map((cabin) => ({
        cabinClass: cabin.cabinClass,
        seatsRemaining: cabin.seatsAvailable,
      })),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  async exportPassengers(user: AuthUser, flightId: string): Promise<string> {
    await this.getModeratorFlight(user, flightId);
    const bookings = await this.bookingModel
      .find(
        {
          segments: { $elemMatch: { flightId: new Types.ObjectId(flightId) } },
          status: { $in: [BookingStatus.CONFIRMED, BookingStatus.COMPLETED, BookingStatus.CANCELLED] },
        },
        {
          reference: 1,
          'passengers.fullName': 1,
          'passengers.type': 1,
          segments: 1,
          seatCount: 1,
          status: 1,
          createdAt: 1,
        },
      )
      .sort({ createdAt: -1, _id: 1 })
      .lean<BookingRead[]>()
      .exec();

    const rows = ['reference,passengerName,cabin,seats,status'];
    for (const booking of bookings) {
      const item = this.toModeratorBookingItem(booking, flightId);
      for (const passenger of item.passengers) {
        rows.push(
          [item.reference ?? '', passenger.fullName, item.cabins.join('; '), item.seats, item.status]
            .map((cell) => this.csvCell(cell))
            .join(','),
        );
      }
    }
    return `${rows.join('\r\n')}\r\n`;
  }

  private async getModeratorFlight(user: AuthUser, flightId: string): Promise<Flight & { _id: Types.ObjectId }> {
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) {
      throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
    }
    assertModeratorAssignment(user, ProviderType.AIRLINE, String(flight.airlineId));
    return flight as Flight & { _id: Types.ObjectId };
  }

  private toModeratorBookingItem(booking: BookingRead, flightId: string): FlightModeratorBookingItemDto {
    const cabins = booking.segments
      .filter((segment) => String(segment.flightId) === flightId)
      .map((segment) => segment.cabinClass);
    return {
      reference: booking.reference,
      passengers: booking.passengers.map((passenger) => ({
        fullName: passenger.fullName,
        type: passenger.type,
      })),
      cabins,
      seats: booking.seatCount,
      status: booking.status as BookingStatus.CONFIRMED | BookingStatus.COMPLETED | BookingStatus.CANCELLED,
    };
  }

  private csvCell(value: string | number): string {
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }

  private async getAirportTimezones(
    segments: Array<{ departureAirport: string; arrivalAirport: string }>,
  ): Promise<AirportTimezones> {
    const codes = [...new Set(segments.flatMap((segment) => [segment.departureAirport, segment.arrivalAirport]))];
    const airports = await this.airportModel
      .find({ _id: { $in: codes } }, { _id: 1, timezone: 1 })
      .lean()
      .exec();
    const timezones = new Map<string, string>();
    for (const airport of airports) {
      if (typeof airport.timezone === 'string' && isValidTimeZone(airport.timezone)) {
        timezones.set(String(airport._id), airport.timezone);
      } else {
        this.logger.warn(`Airport ${String(airport._id)} has no valid IANA timezone; local times will be null.`);
      }
    }
    for (const code of codes) {
      if (!timezones.has(code) && !airports.some((airport) => String(airport._id) === code)) {
        this.logger.warn(`Airport ${code} was not found; local times will be null.`);
      }
    }
    return timezones;
  }

  private localTime(date: Date, airportCode: string, timezones: AirportTimezones): string | null {
    const timezone = timezones.get(airportCode);
    return timezone ? utcToLocal(date, timezone) : null;
  }

  private toListItem(
    booking: BookingRead,
    group: BookingGroup | 'EXPIRED',
    timezones: AirportTimezones,
  ): FlightBookingListItemDto {
    return {
      id: booking._id.toString(),
      reference: booking.reference,
      group,
      status: booking.status,
      tripType: booking.tripType,
      segments: booking.segments.map((segment) => ({
        direction: segment.direction,
        flightId: segment.flightId.toString(),
        flightNumber: segment.flightNumber,
        departureAirport: segment.departureAirport,
        arrivalAirport: segment.arrivalAirport,
        departureAt: segment.departureAt,
        arrivalAt: segment.arrivalAt,
        departureLocalTime: this.localTime(segment.departureAt, segment.departureAirport, timezones),
        arrivalLocalTime: this.localTime(segment.arrivalAt, segment.arrivalAirport, timezones),
        cabinClass: segment.cabinClass,
      })),
      passengerCount:
        booking.passengerCounts.adults + booking.passengerCounts.children + booking.passengerCounts.infants,
      currency: booking.pricing.currency,
      total: booking.pricing.total,
      firstDepartureAt: booking.firstDepartureAt,
    };
  }

  private toHoldResponse(booking: FlightBookingDocument, timezones: AirportTimezones): FlightBookingHoldResponseDto {
    return {
      id: booking._id.toString(),
      status: booking.status,
      tripType: booking.tripType,
      segments: booking.segments.map((segment) => ({
        direction: segment.direction,
        flightId: segment.flightId.toString(),
        cabinId: segment.cabinId.toString(),
        cabinClass: segment.cabinClass,
        airlineId: segment.airlineId.toString(),
        flightNumber: segment.flightNumber,
        departureAirport: segment.departureAirport,
        arrivalAirport: segment.arrivalAirport,
        departureAt: segment.departureAt,
        arrivalAt: segment.arrivalAt,
        departureLocalTime: this.localTime(segment.departureAt, segment.departureAirport, timezones),
        arrivalLocalTime: this.localTime(segment.arrivalAt, segment.arrivalAirport, timezones),
        unitFare: segment.unitFare,
        freeBags: segment.freeBags,
        maxBagKg: segment.maxBagKg,
      })),
      passengerCounts: booking.passengerCounts,
      seatCount: booking.seatCount,
      pricing: booking.pricing,
      expiresAt: booking.expiresAt,
    };
  }

  private async withTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
      const session = await this.bookingModel.db.startSession();
      try {
        let result!: T;
        await session.withTransaction(async () => {
          result = await work(session);
        });
        return result;
      } catch (error) {
        lastError = error;
        if (!this.isRetryableTransactionError(error) || attempt === MAX_TRANSACTION_ATTEMPTS) throw error;
      } finally {
        await session.endSession();
      }
    }
    throw lastError;
  }

  private isRetryableTransactionError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const candidate = error as { code?: number; errorLabels?: string[] };
    return candidate.errorLabels?.includes('TransientTransactionError') === true || candidate.code === 112;
  }
}
