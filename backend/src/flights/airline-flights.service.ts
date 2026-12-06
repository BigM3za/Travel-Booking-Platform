// Owner: Member 3. FLT-30: the moderator's own flight list (every status), with local times. Read-only.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { Paginated } from '../common/dto/paginated.dto';
import { paginate } from '../common/pagination';
import { utcToLocal } from '../common/time';
import { Airport } from '../reference-data/schemas/airport.schema';
import { AirlineFlightItemDto, AirlineFlightsQueryDto } from './dto/airline-list.dto';
import { Airline } from './schemas/airline.schema';
import { Flight } from './schemas/flight.schema';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class AirlineFlightsService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
  ) {}

  /** All flights of one airline, any status, newest departure first by default. The caller checks the assignment. */
  async list(airlineId: string, query: AirlineFlightsQueryDto): Promise<Paginated<AirlineFlightItemDto>> {
    const exists = await this.airlineModel.exists({ _id: airlineId });
    if (!exists) throw new NotFoundException({ code: 'AIRLINE_NOT_FOUND', message: 'Airline not found' });

    const filter: QueryFilter<Flight> = { airlineId: airlineId as unknown as Types.ObjectId };
    if (query.status) filter.status = query.status;
    if (query.search) filter.flightNumber = { $regex: escapeRegex(query.search.toUpperCase()) };

    const page = await paginate(this.flightModel, filter, query, {
      allowedSort: ['departureAt', 'flightNumber', 'status', 'createdAt'],
      defaultSort: '-departureAt',
    });

    const codes = [...new Set(page.items.flatMap((f) => [f.departureAirport, f.arrivalAirport]))];
    const airports = await this.airportModel.find({ _id: { $in: codes } }).lean();
    const zoneOf = new Map(airports.map((a) => [String(a._id), a.timezone]));

    const items: AirlineFlightItemDto[] = page.items.map((f) => {
      const depZone = zoneOf.get(f.departureAirport) ?? 'UTC';
      const arrZone = zoneOf.get(f.arrivalAirport) ?? 'UTC';
      return {
        _id: String((f as unknown as { _id: Types.ObjectId })._id),
        flightNumber: f.flightNumber,
        status: f.status,
        departureAirport: f.departureAirport,
        arrivalAirport: f.arrivalAirport,
        departureAt: f.departureAt,
        arrivalAt: f.arrivalAt,
        departureLocal: utcToLocal(f.departureAt, depZone),
        arrivalLocal: utcToLocal(f.arrivalAt, arrZone),
        departureTimezone: depZone,
        arrivalTimezone: arrZone,
        cabins: f.cabins.map((c) => ({
          _id: String(c._id),
          cabinClass: c.cabinClass,
          seatsTotal: c.seatsTotal,
          seatsAvailable: c.seatsAvailable,
          seatsHeld: c.seatsHeld,
          seatsBooked: c.seatsBooked,
          price: c.price,
        })),
      };
    });

    return { ...page, items };
  }
}