// Owner: Member 1. Read-only access to the seeded reference data (GEN-12, A-40, A-11).
// Other modules may inject this service, or the exported models, to check that an ID exists.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter } from 'mongoose';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { Paginated } from '../common/dto/paginated.dto';
import { paginate } from '../common/pagination';
import { AttractionsQueryDto, CitiesQueryDto } from './dto/reference-data.dto';
import { Attraction } from './schemas/attraction.schema';
import { City } from './schemas/city.schema';
import { Country } from './schemas/country.schema';
import { Currency } from './schemas/currency.schema';

@Injectable()
export class ReferenceDataService {
  constructor(
    @InjectModel(Country.name) private readonly countryModel: Model<Country>,
    @InjectModel(City.name) private readonly cityModel: Model<City>,
    @InjectModel(Currency.name) private readonly currencyModel: Model<Currency>,
    @InjectModel(Attraction.name) private readonly attractionModel: Model<Attraction>,
  ) {}

  listCountries(query: ListQueryDto): Promise<Paginated<Country>> {
    return paginate(this.countryModel, {}, query, { allowedSort: ['name', 'code'], defaultSort: 'name' });
  }

  listCities(query: CitiesQueryDto): Promise<Paginated<City>> {
    const filter: QueryFilter<City> = query.countryCode ? { countryCode: query.countryCode } : {};
    return paginate(this.cityModel, filter, query, { allowedSort: ['name', 'cityId'], defaultSort: 'name' });
  }

  listCurrencies(query: ListQueryDto): Promise<Paginated<Currency>> {
    return paginate(this.currencyModel, {}, query, { allowedSort: ['code'], defaultSort: 'code' });
  }

  listAttractions(query: AttractionsQueryDto): Promise<Paginated<Attraction>> {
    const filter: QueryFilter<Attraction> = query.cityId ? { cityId: query.cityId } : {};
    return paginate(this.attractionModel, filter, query, { allowedSort: ['name', 'attractionId'], defaultSort: 'name' });
  }

  /** For other modules: does this city exist? (ITN-05, HTL-01) */
  async cityExists(cityId: string): Promise<boolean> {
    return (await this.cityModel.exists({ _id: cityId })) !== null;
  }

  /** For other modules: does this country exist? (ITN-01, HTL-01) */
  async countryExists(code: string): Promise<boolean> {
    return (await this.countryModel.exists({ _id: code })) !== null;
  }
}
