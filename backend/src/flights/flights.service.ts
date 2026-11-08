// Owner: Member 3. FLT-03 create flight, FLT-04/FLT-05 cabins, FLT-05 edit flight, FLT-06 cancel flight.
// Later steps add details, search and the rest of cancel here.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { assertModeratorAssignment } from '../accounts/access';
import type { AuthUser } from '../common/auth/auth-user';
import { BookingStatus, FlightStatus, ProviderType } from '../common/enums';
import { localDateOf, localToUtc, utcToLocal } from '../common/time';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { Airport } from '../reference-data/schemas/airport.schema';
import { CabinInventoryService } from './cabin-inventory.service';
import { CreateCabinDto, UpdateCabinDto } from './dto/cabin.dto';
import { CreateFlightDto } from './dto/flight.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { Airline } from './schemas/airline.schema';
import { Flight } from './schemas/flight.schema';

@Injectable()
export class FlightsService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
    // Read-only use: Member 4 owns this collection. We only look up bookings of our own flights.
    @InjectModel(FlightBooking.name) private readonly bookingModel: Model<FlightBooking>,
    private readonly inventory: CabinInventoryService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * FLT-03: the moderator's own airline creates a flight. Times are entered in each airport's local time
   * and stored in UTC. A duplicate (airline, flight number, local departure date) gives 409 DUPLICATE.
   */
  async create(airlineId: string, dto: CreateFlightDto) {
    const airline = await this.airlineModel.findById(airlineId).lean();
    if (!airline) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });
    if (!airline.isActive) {
      throw new ConflictException({ code: 'AIRLINE_INACTIVE', message: 'This airline is deactivated' });
    }

    if (dto.departureAirport === dto.arrivalAirport) {
      throw new BadRequestException({
        code: 'SAME_AIRPORTS',
        message: 'Departure and arrival airports must differ',
        details: [{ field: 'arrivalAirport', messages: ['must be different from departureAirport'] }],
      });
    }

    const airports = await this.airportModel
      .find({ _id: { $in: [dto.departureAirport, dto.arrivalAirport] } })
      .lean();
    const dep = airports.find((a) => a._id === dto.departureAirport);
    const arr = airports.find((a) => a._id === dto.arrivalAirport);
    if (!dep || !arr) {
      const field = !dep ? 'departureAirport' : 'arrivalAirport';
      throw new BadRequestException({
        code: 'UNKNOWN_AIRPORT',
        message: 'Airport is not in the official list (see GET /api/airports)',
        details: [{ field, messages: ['unknown airport code'] }],
      });
    }

    let departureAt: Date;
    let arrivalAt: Date;
    try {
      departureAt = localToUtc(dto.departureLocal, dep.timezone);
      arrivalAt = localToUtc(dto.arrivalLocal, arr.timezone);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_DATE_TIME',
        message: 'departureLocal or arrivalLocal is not a real date and time',
      });
    }

    if (departureAt.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'DEPARTURE_IN_PAST',
        message: 'Departure must be in the future',
        details: [{ field: 'departureLocal', messages: ['must be in the future'] }],
      });
    }
    if (arrivalAt.getTime() <= departureAt.getTime()) {
      throw new BadRequestException({
        code: 'ARRIVAL_NOT_AFTER_DEPARTURE',
        message: 'Arrival must be after departure (compared in UTC)',
        details: [{ field: 'arrivalLocal', messages: ['must be after the departure time'] }],
      });
    }

    const flight = await this.flightModel.create({
      airlineId: airline._id,
      flightNumber: dto.flightNumber,
      departureAirport: dep._id,
      arrivalAirport: arr._id,
      departureAt,
      arrivalAt,
      departureLocalDate: localDateOf(departureAt, dep.timezone),
    });

    return {
      _id: flight._id,
      airlineId: flight.airlineId,
      flightNumber: flight.flightNumber,
      departureAirport: flight.departureAirport,
      arrivalAirport: flight.arrivalAirport,
      departureAt: flight.departureAt,
      arrivalAt: flight.arrivalAt,
      departureLocal: utcToLocal(flight.departureAt, dep.timezone),
      arrivalLocal: utcToLocal(flight.arrivalAt, arr.timezone),
      departureTimezone: dep.timezone,
      arrivalTimezone: arr.timezone,
      status: flight.status,
    };
  }

  /** Loads a flight and checks that the moderator manages its airline (403) and that it is Scheduled (409). */
  private async loadOwnEditableFlight(flightId: string, user: AuthUser) {
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
    assertModeratorAssignment(user, ProviderType.AIRLINE, String(flight.airlineId));
    if (flight.status !== FlightStatus.SCHEDULED) {
      throw new ConflictException({ code: 'FLIGHT_NOT_EDITABLE', message: 'Only Scheduled flights can be edited' });
    }
    return flight;
  }

  /**
   * FLT-05: edit airports and/or local times of an own Scheduled flight.
   * - Airports are locked once the flight has an active booking (Pending Payment or Confirmed).
   * - A time change notifies the passengers of Confirmed bookings.
   * Fields that are not sent keep their stored UTC instant.
   */
  async update(flightId: string, user: AuthUser, dto: UpdateFlightDto) {
    const flight = await this.loadOwnEditableFlight(flightId, user);

    if (
      dto.departureAirport === undefined &&
      dto.arrivalAirport === undefined &&
      dto.departureLocal === undefined &&
      dto.arrivalLocal === undefined
    ) {
      throw new BadRequestException({
        code: 'NOTHING_TO_UPDATE',
        message: 'Send at least one of: departureAirport, arrivalAirport, departureLocal, arrivalLocal',
      });
    }

    const depCode = dto.departureAirport ?? flight.departureAirport;
    const arrCode = dto.arrivalAirport ?? flight.arrivalAirport;
    if (depCode === arrCode) {
      throw new BadRequestException({
        code: 'SAME_AIRPORTS',
        message: 'Departure and arrival airports must differ',
        details: [{ field: 'arrivalAirport', messages: ['must be different from departureAirport'] }],
      });
    }

    const airports = await this.airportModel.find({ _id: { $in: [depCode, arrCode] } }).lean();
    const dep = airports.find((a) => a._id === depCode);
    const arr = airports.find((a) => a._id === arrCode);
    if (!dep || !arr) {
      throw new BadRequestException({
        code: 'UNKNOWN_AIRPORT',
        message: 'Airport is not in the official list (see GET /api/airports)',
        details: [{ field: !dep ? 'departureAirport' : 'arrivalAirport', messages: ['unknown airport code'] }],
      });
    }

    const airportsChange = depCode !== flight.departureAirport || arrCode !== flight.arrivalAirport;
    const activeBookings = await this.bookingModel
      .find(
        {
          'segments.flightId': flight._id,
          status: { $in: [BookingStatus.PENDING_PAYMENT, BookingStatus.CONFIRMED] },
        },
        { userId: 1, status: 1 },
      )
      .lean();
    if (airportsChange && activeBookings.length > 0) {
      throw new ConflictException({
        code: 'AIRPORTS_LOCKED',
        message: 'Airports cannot be changed once the flight has a booking',
      });
    }

    let departureAt = flight.departureAt;
    let arrivalAt = flight.arrivalAt;
    try {
      if (dto.departureLocal !== undefined) departureAt = localToUtc(dto.departureLocal, dep.timezone);
      if (dto.arrivalLocal !== undefined) arrivalAt = localToUtc(dto.arrivalLocal, arr.timezone);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_DATE_TIME',
        message: 'departureLocal or arrivalLocal is not a real date and time',
      });
    }

    if (departureAt.getTime() <= Date.now()) {
      throw new BadRequestException({
        code: 'DEPARTURE_IN_PAST',
        message: 'Departure must be in the future',
        details: [{ field: 'departureLocal', messages: ['must be in the future'] }],
      });
    }
    if (arrivalAt.getTime() <= departureAt.getTime()) {
      throw new BadRequestException({
        code: 'ARRIVAL_NOT_AFTER_DEPARTURE',
        message: 'Arrival must be after departure (compared in UTC)',
        details: [{ field: 'arrivalLocal', messages: ['must be after the departure time'] }],
      });
    }

    // A unique-index clash (same airline, flight number and local date) becomes 409 DUPLICATE automatically.
    const updated = await this.flightModel.findOneAndUpdate(
      { _id: flightId, status: FlightStatus.SCHEDULED },
      {
        $set: {
          departureAirport: depCode,
          arrivalAirport: arrCode,
          departureAt,
          arrivalAt,
          departureLocalDate: localDateOf(departureAt, dep.timezone),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) {
      throw new ConflictException({ code: 'FLIGHT_NOT_EDITABLE', message: 'Only Scheduled flights can be edited' });
    }

    const timeChanged =
      departureAt.getTime() !== flight.departureAt.getTime() || arrivalAt.getTime() !== flight.arrivalAt.getTime();
    const departureLocal = utcToLocal(updated.departureAt, dep.timezone);
    const arrivalLocal = utcToLocal(updated.arrivalAt, arr.timezone);

    if (timeChanged) {
      const passengerIds: Types.ObjectId[] = activeBookings
        .filter((b) => b.status === BookingStatus.CONFIRMED)
        .map((b) => b.userId);
      await this.notifications.notifyMany(passengerIds, {
        type: NotificationType.FLIGHT_SCHEDULE_CHANGED,
        title: 'Flight schedule changed',
        message: `Flight ${updated.flightNumber} now departs ${departureLocal} (${dep.timezone}) and arrives ${arrivalLocal} (${arr.timezone}).`,
      });
    }

    return {
      _id: updated._id,
      airlineId: updated.airlineId,
      flightNumber: updated.flightNumber,
      departureAirport: updated.departureAirport,
      arrivalAirport: updated.arrivalAirport,
      departureAt: updated.departureAt,
      arrivalAt: updated.arrivalAt,
      departureLocal,
      arrivalLocal,
      departureTimezone: dep.timezone,
      arrivalTimezone: arr.timezone,
      status: updated.status,
    };
  }

  /** FLT-04: add a cabin. One atomic update: the class must not exist yet on this flight. */
  async addCabin(flightId: string, user: AuthUser, dto: CreateCabinDto) {
    await this.loadOwnEditableFlight(flightId, user);
    const updated = await this.flightModel.findOneAndUpdate(
      { _id: flightId, status: FlightStatus.SCHEDULED, 'cabins.cabinClass': { $ne: dto.cabinClass } },
      {
        $push: {
          cabins: {
            cabinClass: dto.cabinClass,
            seatsTotal: dto.seatsTotal,
            seatsAvailable: dto.seatsTotal,
            seatsHeld: 0,
            seatsBooked: 0,
            price: dto.price,
            freeBags: dto.freeBags,
            maxBagKg: dto.maxBagKg,
          },
        },
      },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) {
      throw new ConflictException({
        code: 'CABIN_CLASS_EXISTS',
        message: `This flight already has a ${dto.cabinClass} cabin`,
      });
    }
    return updated.cabins.find((c) => c.cabinClass === dto.cabinClass);
  }

  /**
   * FLT-05: edit price, bags and/or seat count of one cabin. A new seatsTotal becomes a capacity change
   * through CabinInventoryService, so it can never go below the seats already held or booked.
   * Existing bookings keep their agreed price (they store their own copy).
   */
  async updateCabin(flightId: string, cabinId: string, user: AuthUser, dto: UpdateCabinDto) {
    const flight = await this.loadOwnEditableFlight(flightId, user);
    const cabin = flight.cabins.find((c) => String(c._id) === cabinId);
    if (!cabin) throw new NotFoundException({ code: 'CABIN_NOT_FOUND', message: 'Cabin not found' });

    const set: Record<string, number> = {};
    if (dto.price !== undefined) set['cabins.$.price'] = dto.price;
    if (dto.freeBags !== undefined) set['cabins.$.freeBags'] = dto.freeBags;
    if (dto.maxBagKg !== undefined) set['cabins.$.maxBagKg'] = dto.maxBagKg;
    const changesSeats = dto.seatsTotal !== undefined && dto.seatsTotal !== cabin.seatsTotal;

    if (Object.keys(set).length === 0 && dto.seatsTotal === undefined) {
      throw new BadRequestException({
        code: 'NOTHING_TO_UPDATE',
        message: 'Send at least one of: seatsTotal, price, freeBags, maxBagKg',
      });
    }

    // The capacity change can fail (409), so it goes first and nothing else is changed in that case.
    if (changesSeats) await this.inventory.changeCapacity(flightId, cabinId, dto.seatsTotal! - cabin.seatsTotal);

    const result =
      Object.keys(set).length > 0
        ? await this.flightModel.findOneAndUpdate(
            { _id: flightId, cabins: { $elemMatch: { _id: cabinId } } },
            { $set: set },
            { returnDocument: 'after', runValidators: true },
          )
        : await this.flightModel.findById(flightId);
    return result?.cabins.find((c) => String(c._id) === cabinId);
  }

  /**
   * FLT-06: an airline moderator cancels a flight of their own airline.
   * Step 4: checks + status change. Later steps add the bookings and the notifications.
   */
  async cancel(flightId: string, user: AuthUser) {
    // 1. Does the flight exist?
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });

    // 2. Is it the moderator's own airline? (throws 403 if not)
    assertModeratorAssignment(user, ProviderType.AIRLINE, String(flight.airlineId));

    // 3. Is it still Scheduled? Cancelled and Departed flights can't be cancelled.
    if (flight.status !== FlightStatus.SCHEDULED) {
      throw new ConflictException({
        code: 'FLIGHT_NOT_CANCELLABLE',
        message: 'Only Scheduled flights can be cancelled',
      });
    }

    // 4. Change the status. The condition "status: SCHEDULED" makes this safe: if two requests
    //    arrive at the same moment, only one of them finds a Scheduled flight and the other gets null.
    const cancelled = await this.flightModel.findOneAndUpdate(
      { _id: flightId, status: FlightStatus.SCHEDULED },
      { $set: { status: FlightStatus.CANCELLED, cancelledAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!cancelled) {
      throw new ConflictException({
        code: 'FLIGHT_NOT_CANCELLABLE',
        message: 'Only Scheduled flights can be cancelled',
      });
    }

    // 5. Build the response (same shape as the other flight endpoints, with local times).
    const airports = await this.airportModel
      .find({ _id: { $in: [cancelled.departureAirport, cancelled.arrivalAirport] } })
      .lean();
    const dep = airports.find((a) => a._id === cancelled.departureAirport)!;
    const arr = airports.find((a) => a._id === cancelled.arrivalAirport)!;

    return {
      _id: cancelled._id,
      airlineId: cancelled.airlineId,
      flightNumber: cancelled.flightNumber,
      departureAirport: cancelled.departureAirport,
      arrivalAirport: cancelled.arrivalAirport,
      departureAt: cancelled.departureAt,
      arrivalAt: cancelled.arrivalAt,
      departureLocal: utcToLocal(cancelled.departureAt, dep.timezone),
      arrivalLocal: utcToLocal(cancelled.arrivalAt, arr.timezone),
      departureTimezone: dep.timezone,
      arrivalTimezone: arr.timezone,
      status: cancelled.status,
    };
  }
}