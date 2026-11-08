// Owner: Member 3. FLT-02: GET /api/airports (public, read-only).
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { Paginated } from '../common/dto/paginated.dto';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import { Airport } from '../reference-data/schemas/airport.schema';
import { AirportsService } from './airports.service';
import { AirportDto, AirportsQueryDto } from './dto/airport.dto';

@ApiTags('Airports')
@Public()
@Controller('airports')
export class AirportsController {
  constructor(private readonly airports: AirportsService) {}

  @Get()
  @ApiOperation({
    summary: 'FLT-02: List airports',
    description:
      'Read-only list of the official airports with their IANA time zone. Flight creation and search accept only these airports. Sort: iataCode, name.',
  })
  @ApiPaginatedResponse(AirportDto)
  @ApiStandardErrors(400)
  list(@Query() query: AirportsQueryDto): Promise<Paginated<Airport>> {
    return this.airports.list(query);
  }
}
