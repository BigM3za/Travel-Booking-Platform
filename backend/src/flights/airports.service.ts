// Owner: Member 3. FLT-02: read-only airport list from the seeded reference data.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
import { Paginated } from '../common/dto/paginated.dto';
import { paginate } from '../common/pagination';
import { Airport } from '../reference-data/schemas/airport.schema';
import { AirportsQueryDto } from './dto/airport.dto';

@Injectable()
export class AirportsService {
  constructor(@InjectModel(Airport.name) private readonly airportModel: Model<Airport>) {}

  /** FLT-02: list airports, optionally of one city or country. An empty result is 200 with items: []. */
  list(query: AirportsQueryDto): Promise<Paginated<Airport>> {
    const filter: QueryFilter<Airport> = {};
    if (query.cityId) filter.cityId = query.cityId;
    if (query.countryCode) filter.countryCode = query.countryCode;
    return paginate(this.airportModel, filter, query, {
      allowedSort: ['iataCode', 'name'],
      defaultSort: 'iataCode',
    });
  }
}
