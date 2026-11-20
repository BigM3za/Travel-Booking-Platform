// Owner: Member 1. Public, read-only lists of the official reference data (GEN-12, A-40, A-11).
// This is also the example module: copy its shape (tag, REQ-ID summaries, ListQueryDto, envelope,
// standard errors) for your own controllers.
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { Paginated } from '../common/dto/paginated.dto';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  AttractionDto,
  AttractionsQueryDto,
  CitiesQueryDto,
  CityDto,
  CountryDto,
  CurrencyDto,
} from './dto/reference-data.dto';
import { ReferenceDataService } from './reference-data.service';
import { Attraction } from './schemas/attraction.schema';
import { City } from './schemas/city.schema';
import { Country } from './schemas/country.schema';
import { Currency } from './schemas/currency.schema';

@ApiTags('Reference data')
@Public()
@Controller()
export class ReferenceDataController {
  constructor(private readonly referenceData: ReferenceDataService) {}

  @Get('countries')
  @ApiOperation({
    summary: 'GEN-12: List countries',
    description: 'The official countries (ITN-01 picks itinerary countries from this list). Sort: name, code.',
  })
  @ApiPaginatedResponse(CountryDto)
  @ApiStandardErrors(400)
  listCountries(@Query() query: ListQueryDto): Promise<Paginated<Country>> {
    return this.referenceData.listCountries(query);
  }

  @Get('cities')
  @ApiOperation({
    summary: 'GEN-12: List cities',
    description: 'The official cities with their IANA time zone, optionally of one country (ITN-05, HTL-01). Sort: name, cityId.',
  })
  @ApiPaginatedResponse(CityDto)
  @ApiStandardErrors(400)
  listCities(@Query() query: CitiesQueryDto): Promise<Paginated<City>> {
    return this.referenceData.listCities(query);
  }

  @Get('currencies')
  @ApiOperation({
    summary: 'GEN-12: List supported currencies',
    description: 'The supported currencies (A-07), used for preferred currency (ACC-09) and budgets (ITN-14, ITN-18). Sort: code.',
  })
  @ApiPaginatedResponse(CurrencyDto)
  @ApiStandardErrors(400)
  listCurrencies(@Query() query: ListQueryDto): Promise<Paginated<Currency>> {
    return this.referenceData.listCurrencies(query);
  }

  @Get('attractions')
  @ApiOperation({
    summary: 'GEN-12: List attractions',
    description: 'A-11. The official attractions, optionally of one city; usable as itinerary activity names. Sort: name, attractionId.',
  })
  @ApiPaginatedResponse(AttractionDto)
  @ApiStandardErrors(400)
  listAttractions(@Query() query: AttractionsQueryDto): Promise<Paginated<Attraction>> {
    return this.referenceData.listAttractions(query);
  }
}
