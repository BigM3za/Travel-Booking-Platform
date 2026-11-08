// Owner: Member 3. FLT-03: flight endpoints. Later: declare GET /flights/search BEFORE GET /flights/:id.
import { Body, Controller, ForbiddenException, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { CreateFlightDto, FlightDto } from './dto/flight.dto';
import { FlightsService } from './flights.service';

@ApiTags('Flights')
@Controller('flights')
export class FlightsController {
  constructor(private readonly flights: FlightsService) {}

  @Post()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'FLT-03: Create a flight for my airline (assigned moderator)',
    description:
      'Departure and arrival are entered in each airport\'s local time and stored in UTC. The airline is taken from the moderator\'s assignment. Add cabins afterwards with POST /api/flights/{id}/cabins (FLT-04).',
  })
  @ApiCreatedResponse({ type: FlightDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  create(@Body() dto: CreateFlightDto, @CurrentUser() user: AuthUser) {
    const assignment = user.moderatorAssignment;
    if (!assignment || assignment.providerType !== ProviderType.AIRLINE) {
      throw new ForbiddenException({ code: 'PROVIDER_NOT_ASSIGNED', message: 'No airline is assigned to you' });
    }
    return this.flights.create(assignment.providerId, dto);
  }
}