// Owner: Member 3. FLT-11, FLT-12 (a, c), FLT-15, FLT-30, GEN-06: public flight search. Read-only.
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { LIMITS, PLATFORM_CURRENCY } from '../common/constants';
import { CabinClass, FlightStatus, TripType } from '../common/enums';
import { roundMoney } from '../common/money';
import { parseSort } from '../common/pagination';
import { dateOnlyToUtc, utcToLocal } from '../common/time';
import { Airport } from '../reference-data/schemas/airport.schema';
import {
  FlightSearchPageDto,
  FlightSearchQueryDto,
  FlightSearchResponseDto,
  FlightSearchResultDto,
} from './dto/flight-search.dto';
import { Airline } from './schemas/airline.schema';
import { Flight } from './schemas/flight.schema';

const CABIN_ORDER: CabinClass[] = [
  CabinClass.ECONOMY,
  CabinClass.PREMIUM_ECONOMY,
  CabinClass.BUSINESS,
  CabinClass.FIRST,
];

type SortKey = 'price' | 'duration' | 'departure';
interface SortSpec {
  key: SortKey;
  direction: 1 | -1;
}

@Injectable()
export class FlightSearchService {
  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
  ) {}

  /** FLT-11 / FLT-12 / FLT-15: one-way or round-trip search. An empty result is 200 with items: []. */
  async search(q: FlightSearchQueryDto): Promise<FlightSearchResponseDto> {
    // Shared sort syntax (api-conventions section 4): "price", "-price", "duration", "-duration", "departure", "-departure".
    const sort = this.parseSortParam(q.sort);

    if (q.infants > q.adults) {
      throw new BadRequestException({
        code: 'INVALID_PASSENGERS',
        message: 'There cannot be more infants than adults',
        details: [{ field: 'infants', messages: ['must not be greater than adults'] }],
      });
    }
    if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice) {
      throw new BadRequestException({
        code: 'INVALID_PRICE_RANGE',
        message: 'minPrice must not be greater than maxPrice',
        details: [{ field: 'minPrice', messages: ['must not be greater than maxPrice'] }],
      });
    }
    if (q.from === q.to) {
      throw new BadRequestException({
        code: 'SAME_AIRPORTS',
        message: 'Departure and arrival airports must differ',
        details: [{ field: 'to', messages: ['must be different from from'] }],
      });
    }
    this.assertRealDate(q.departureDate, 'departureDate');
    if (q.returnDate) {
      this.assertRealDate(q.returnDate, 'returnDate');
      if (q.returnDate < q.departureDate) {
        throw new BadRequestException({
          code: 'INVALID_DATES',
          message: 'returnDate must not be before departureDate',
          details: [{ field: 'returnDate', messages: ['must be on or after departureDate'] }],
        });
      }
    }

    const airports = await this.airportModel.find({ _id: { $in: [q.from, q.to] } }).lean();
    const dep = airports.find((a) => a._id === q.from);
    const arr = airports.find((a) => a._id === q.to);
    if (!dep || !arr) {
      throw new BadRequestException({
        code: 'UNKNOWN_AIRPORT',
        message: 'Airport is not in the official list (see GET /api/airports)',
        details: [{ field: !dep ? 'from' : 'to', messages: ['unknown airport code'] }],
      });
    }

    const outbound = this.toPage(await this.findLeg(dep, arr, q.departureDate, q), q, sort);
    if (!q.returnDate) return { tripType: TripType.ONE_WAY, outbound };
    const back = this.toPage(await this.findLeg(arr, dep, q.returnDate, q), q, sort);
    return { tripType: TripType.ROUND_TRIP, outbound, return: back };
  }

  /** Reuses the shared parser so a bad field gives the standard 400 INVALID_SORT. */
  private parseSortParam(sort: string | undefined): SortSpec {
    const parsed = parseSort(sort, { allowedSort: ['price', 'duration', 'departure'], defaultSort: 'departure' });
    const [field, order] = Object.entries(parsed)[0];
    return { key: field as SortKey, direction: order === -1 ? -1 : 1 };
  }

  private assertRealDate(value: string, field: string): void {
    try {
      dateOnlyToUtc(value);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_DATE',
        message: `${field} is not a real calendar date`,
        details: [{ field, messages: ['not a real calendar date'] }],
      });
    }
  }

  /**
   * Whole-party fare, rounded exactly like the booking (A-42, Member 4's calculateFlightPricing):
   * each infant's 10% fare is rounded first (same formula: fare * 0.1), then the sum is rounded.
   */
  private totalFare(price: number, q: FlightSearchQueryDto): number {
    const infantFare = roundMoney(price * (LIMITS.infantFarePercent / 100));
    return roundMoney(price * (q.adults + q.children) + q.infants * infantFare);
  }

  /** Scheduled flights of active airlines on one route and local date with a qualifying cabin. */
  private async findLeg(
    dep: Airport,
    arr: Airport,
    localDate: string,
    q: FlightSearchQueryDto,
  ): Promise<FlightSearchResultDto[]> {
    const flights = await this.flightModel
      .find({
        departureAirport: dep._id,
        arrivalAirport: arr._id,
        departureLocalDate: localDate,
        status: FlightStatus.SCHEDULED,
        departureAt: { $gt: new Date() },
      })
      .lean();
    if (flights.length === 0) return [];

    const airlineIds = [...new Set(flights.map((f) => String(f.airlineId)))];
    const airlines = await this.airlineModel.find({ _id: { $in: airlineIds }, isActive: true }).lean();
    const airlineById = new Map(airlines.map((a) => [String(a._id), a]));
    const seatsNeeded = q.adults + q.children; // infants take no seat

    const results: FlightSearchResultDto[] = [];
    for (const f of flights) {
      const airline = airlineById.get(String(f.airlineId));
      if (!airline) continue;
      const cabins = f.cabins
        .filter((c) => (!q.cabinClass || c.cabinClass === q.cabinClass) && c.seatsAvailable >= seatsNeeded)
        .map((c) => ({ c, total: this.totalFare(c.price, q) }))
        .filter((x) => (q.minPrice === undefined || x.total >= q.minPrice) && (q.maxPrice === undefined || x.total <= q.maxPrice))
        .sort((a, b) => a.total - b.total || CABIN_ORDER.indexOf(a.c.cabinClass) - CABIN_ORDER.indexOf(b.c.cabinClass));
      if (cabins.length === 0) continue;

      results.push({
        _id: String(f._id),
        flightNumber: f.flightNumber,
        airline: {
          _id: String(airline._id),
          name: airline.name,
          code: airline.code,
          logoUrl: airline.logo?.url ?? null,
          isActive: airline.isActive,
        },
        departure: {
          airport: { code: dep.iataCode, name: dep.name, cityId: dep.cityId, countryCode: dep.countryCode, timezone: dep.timezone },
          at: f.departureAt,
          local: utcToLocal(f.departureAt, dep.timezone),
        },
        arrival: {
          airport: { code: arr.iataCode, name: arr.name, cityId: arr.cityId, countryCode: arr.countryCode, timezone: arr.timezone },
          at: f.arrivalAt,
          local: utcToLocal(f.arrivalAt, arr.timezone),
        },
        durationMinutes: Math.round((f.arrivalAt.getTime() - f.departureAt.getTime()) / 60000),
        fromPrice: cabins[0].total,
        currency: PLATFORM_CURRENCY,
        cabins: cabins.map(({ c, total }) => ({
          _id: String(c._id),
          cabinClass: c.cabinClass,
          pricePerSeat: c.price,
          totalPrice: total,
          seatsRemaining: c.seatsAvailable,
          baggage: { freeBags: c.freeBags, maxBagKg: c.maxBagKg },
        })),
      });
    }
    return results;
  }

  /** Sort in memory (the price is computed, so paginate() cannot be used) and paginate (GEN-05). */
  private toPage(results: FlightSearchResultDto[], q: FlightSearchQueryDto, sort: SortSpec): FlightSearchPageDto {
    const keyOf = (r: FlightSearchResultDto) =>
      sort.key === 'price' ? r.fromPrice : sort.key === 'duration' ? r.durationMinutes : r.departure.at.getTime();
    results.sort(
      (a, b) =>
        (keyOf(a) - keyOf(b)) * sort.direction ||
        a.departure.at.getTime() - b.departure.at.getTime() ||
        a.flightNumber.localeCompare(b.flightNumber),
    );
    const total = results.length;
    const start = (q.page - 1) * q.limit;
    return {
      items: results.slice(start, start + q.limit),
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.ceil(total / q.limit),
    };
  }
}