// Owner: Member 3. FLT-17, FLT-30, GEN-06: public flight details. Read-only.
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CabinClass, FlightStatus } from '../common/enums';
import { utcToLocal } from '../common/time';
import { Airport } from '../reference-data/schemas/airport.schema';
import { FlightDetailsDto } from './dto/flight-details.dto';
import { Airline } from './schemas/airline.schema';
import { Flight } from './schemas/flight.schema';

const CABIN_ORDER: CabinClass[] = [
  CabinClass.ECONOMY,
  CabinClass.PREMIUM_ECONOMY,
  CabinClass.BUSINESS,
  CabinClass.FIRST,
];

@Injectable()
export class FlightDetailsService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
  ) {}

  /** FLT-17: everything a traveler needs to choose a flight. Cancelled and Departed flights are shown too (A-305). */
  async findOne(flightId: string): Promise<FlightDetailsDto> {
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });

    const [airline, airports] = await Promise.all([
      this.airlineModel.findById(flight.airlineId).lean(),
      this.airportModel.find({ _id: { $in: [flight.departureAirport, flight.arrivalAirport] } }).lean(),
    ]);
    const dep = airports.find((a) => a._id === flight.departureAirport);
    const arr = airports.find((a) => a._id === flight.arrivalAirport);
    if (!airline || !dep || !arr) {
      throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight data is incomplete' });
    }

    const summary = (a: Airport) => ({
      code: a.iataCode,
      name: a.name,
      cityId: a.cityId,
      countryCode: a.countryCode,
      timezone: a.timezone,
    });

    const cabins = [...flight.cabins]
      .sort((a, b) => CABIN_ORDER.indexOf(a.cabinClass) - CABIN_ORDER.indexOf(b.cabinClass))
      .map((c) => ({
        _id: String(c._id),
        cabinClass: c.cabinClass,
        price: c.price,
        seatsRemaining: c.seatsAvailable,
        seatsTotal: c.seatsTotal,
        baggage: { freeBags: c.freeBags, maxBagKg: c.maxBagKg },
      }));

    const tiers = [...(airline.cancellationPolicy?.tiers ?? [])]
      .sort((a, b) => b.daysBefore - a.daysBefore)
      .map((t) => ({ daysBefore: t.daysBefore, refundPercent: t.refundPercent }));

    return {
      _id: String(flight._id),
      flightNumber: flight.flightNumber,
      status: flight.status,
      bookable:
        flight.status === FlightStatus.SCHEDULED && airline.isActive && flight.departureAt.getTime() > Date.now(),
      airline: {
        _id: String(airline._id),
        name: airline.name,
        code: airline.code,
        logoUrl: airline.logo?.url ?? null,
        isActive: airline.isActive,
      },
      departure: {
        airport: summary(dep),
        at: flight.departureAt,
        local: utcToLocal(flight.departureAt, dep.timezone),
      },
      arrival: {
        airport: summary(arr),
        at: flight.arrivalAt,
        local: utcToLocal(flight.arrivalAt, arr.timezone),
      },
      durationMinutes: Math.round((flight.arrivalAt.getTime() - flight.departureAt.getTime()) / 60000),
      cabins,
      extraBagPolicy: airline.baggagePolicy
        ? { extraBagPrice: airline.baggagePolicy.extraBagPrice, maxExtraBags: airline.baggagePolicy.maxExtraBags }
        : null,
      cancellationPolicy: { tiers },
    };
  }
}