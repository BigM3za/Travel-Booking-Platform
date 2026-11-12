import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { HOLD_MINUTES, DEFAULT_PAGE_SIZE } from '../common/constants';
import { Paginated } from '../common/dto/paginated.dto';
import { BookingStatus, ExpiryReason, FlightStatus, PassengerType, TripType } from '../common/enums';
import { parseSort } from '../common/pagination';
import { CabinInventoryService } from '../flights/cabin-inventory.service';
import { Airline } from '../flights/schemas/airline.schema';
import { Flight } from '../flights/schemas/flight.schema';
import {
  FlightBookingDetailDto,
  FlightBookingHoldResponseDto,
  FlightBookingListItemDto,
  FlightBookingListQueryDto,
  CompleteFlightBookingDto,
  HoldFlightBookingDto,
} from './dto/flight-booking.dto';
import {
  BookingGroup,
  validatePassengerDetails,
  assertBookingTransition,
  calculateFlightPricing,
  groupFlightBooking,
  validatePassengerCounts,
  validateRoundTripSegments,
} from './rules';
import { FlightBooking, FlightBookingDocument, SegmentDirection } from './schemas/flight-booking.schema';

type BookingRead = FlightBooking & { _id: Types.ObjectId };
type PayableBooking = Pick<FlightBooking, 'status' | 'expiresAt'>;

const MAX_TRANSACTION_ATTEMPTS = 3;

@Injectable()
export class FlightBookingsService {
  constructor(
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBookingDocument>,
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    private readonly inventory: CabinInventoryService,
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

    const booking = await this.withTransaction(async (session) => {
      for (const segment of prepared) {
        await this.inventory.hold(String(segment.flight._id), String(segment.cabin._id), seatCount, session);
      }
      const [created] = await this.bookingModel.create([bookingData], { session });
      return created;
    });

    return this.toHoldResponse(booking);
  }

  async addPassengers(
    userId: string,
    dto: CompleteFlightBookingDto,
  ): Promise<FlightBookingDetailDto> {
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

    const now = new Date();
    const eligible = bookings
      .map((booking) => ({ booking, group: this.resolveGroup(booking, query.group, query.status, now) }))
      .filter((entry): entry is { booking: BookingRead; group: BookingGroup | 'EXPIRED' } => entry.group !== null);
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const start = (page - 1) * limit;

    return {
      items: eligible.slice(start, start + limit).map(({ booking, group }) => this.toListItem(booking, group)),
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
    return {
      ...this.toListItem(booking, group),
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
    };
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

  private toListItem(booking: BookingRead, group: BookingGroup | 'EXPIRED'): FlightBookingListItemDto {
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
        cabinClass: segment.cabinClass,
      })),
      passengerCount:
        booking.passengerCounts.adults + booking.passengerCounts.children + booking.passengerCounts.infants,
      currency: booking.pricing.currency,
      total: booking.pricing.total,
      firstDepartureAt: booking.firstDepartureAt,
    };
  }

  private toHoldResponse(booking: FlightBookingDocument): FlightBookingHoldResponseDto {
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
