// Owner: Member 3. ITN-26: flights to the first day's city of my itinerary. Reuses FlightSearchService (FLT-11, FLT-12).
// Member 7's Itinerary is only read here (forFeature), and its date helpers are only imported.
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth/auth-user';
import { TripType } from '../common/enums';
import { addDays } from '../common/time';
import { toDateOnly } from '../itineraries/itinerary-view';
import { Itinerary } from '../itineraries/schemas/itinerary.schema';
import { Airport } from '../reference-data/schemas/airport.schema';
import { FlightSearchQueryDto } from './dto/flight-search.dto';
import { ItineraryFlightsQueryDto } from './dto/itinerary-flights.dto';
import { FlightSearchService } from './flight-search.service';

@Injectable()
export class ItineraryFlightsService {
  constructor(
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
    @InjectModel(Airport.name) private readonly airports: Model<Airport>,
    private readonly flightSearch: FlightSearchService,
  ) {}

  async search(itineraryId: string, user: AuthUser, query: ItineraryFlightsQueryDto) {
    const itinerary = await this.itineraries
      .findOne({ _id: new Types.ObjectId(itineraryId), ownerId: new Types.ObjectId(user.id) })
      .lean();
    if (!itinerary) throw new NotFoundException({ code: 'ITINERARY_NOT_FOUND', message: 'Itinerary not found' });
    if (itinerary.days.length === 0) {
      throw new BadRequestException({
        code: 'ITINERARY_HAS_NO_DAYS',
        message: 'This itinerary has no days yet, so there is no destination city to fly to',
      });
    }

    const startDate = toDateOnly(itinerary.startDate);
    const lastDate = addDays(startDate, itinerary.days.length - 1);
    const cityId = itinerary.days[0].cityId;

    if (query.tripType === TripType.ONE_WAY && query.returnDate) {
      throw new BadRequestException({
        code: 'INVALID_TRIP_TYPE',
        message: 'A one-way search cannot have a returnDate',
        details: [{ field: 'returnDate', messages: ['remove returnDate or use tripType=ROUND_TRIP'] }],
      });
    }
    const roundTrip = query.tripType === TripType.ROUND_TRIP || query.returnDate !== undefined;
    const departureDate = query.departureDate ?? startDate;
    const returnDate = roundTrip ? (query.returnDate ?? lastDate) : undefined;

    const inCity = await this.airports.find({ cityId }).sort({ _id: 1 }).lean();
    if (inCity.length === 0) {
      throw new BadRequestException({
        code: 'NO_AIRPORT_IN_CITY',
        message: "There is no airport in the itinerary's first city",
      });
    }
    const destinations = inCity.filter((a) => a._id !== query.from);
    if (destinations.length === 0) {
      throw new BadRequestException({
        code: 'ORIGIN_IS_DESTINATION',
        message: "The origin is the only airport in the itinerary's first city",
        details: [{ field: 'from', messages: ['choose an airport outside the first day city'] }],
      });
    }

    const results = [];
    for (const airport of destinations) {
      const search = Object.assign(new FlightSearchQueryDto(), {
        from: query.from,
        to: airport._id,
        departureDate,
        returnDate,
        adults: query.adults,
        children: query.children,
        infants: query.infants,
        cabinClass: query.cabinClass,
        minPrice: query.minPrice,
        maxPrice: query.maxPrice,
        page: query.page,
        limit: query.limit,
        sort: query.sort,
      });
      const found = await this.flightSearch.search(search);
      results.push({
        airport: { code: airport.iataCode, name: airport.name, cityId: airport.cityId, countryCode: airport.countryCode },
        ...found,
      });
    }

    return {
      itineraryId,
      cityId,
      tripType: roundTrip ? TripType.ROUND_TRIP : TripType.ONE_WAY,
      departureDate,
      returnDate: returnDate ?? null,
      destinations: results,
    };
  }
}