// Owner: Member 3. FLT-03 create flight, FLT-04/FLT-05 cabins. Later steps add edit, details, search and cancel here.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { assertModeratorAssignment } from '../accounts/access';
import type { AuthUser } from '../common/auth/auth-user';
import { FlightStatus, ProviderType } from '../common/enums';
import { localDateOf, localToUtc, utcToLocal } from '../common/time';
import { Airport } from '../reference-data/schemas/airport.schema';
import { CabinInventoryService } from './cabin-inventory.service';
import { CreateCabinDto, UpdateCabinDto } from './dto/cabin.dto';
import { CreateFlightDto } from './dto/flight.dto';
import { Airline } from './schemas/airline.schema';
import { Flight } from './schemas/flight.schema';

@Injectable()
export class FlightsService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
    private readonly inventory: CabinInventoryService,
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
}