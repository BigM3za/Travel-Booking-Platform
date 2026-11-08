// Owner: Member 3. FLT-03: create a flight. Later steps add edit, details, search and cancel here.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { localDateOf, localToUtc, utcToLocal } from '../common/time';
import { Airport } from '../reference-data/schemas/airport.schema';
import { CreateFlightDto } from './dto/flight.dto';
import { Airline } from './schemas/airline.schema';
import { Flight } from './schemas/flight.schema';

@Injectable()
export class FlightsService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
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
}