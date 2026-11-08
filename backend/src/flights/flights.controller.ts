// Owner: Member 3. FLT-03 flights, FLT-05 edit flight, FLT-04/FLT-05 cabins, FLT-17 details.
// IMPORTANT: when GET /flights/search is added, declare it ABOVE GET /flights/:id.
import { Body, Controller, ForbiddenException, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Public } from '../common/decorators/public.decorator';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { CabinDto, CreateCabinDto, UpdateCabinDto } from './dto/cabin.dto';
import { FlightDetailsDto } from './dto/flight-details.dto';
import { CreateFlightDto, FlightDto } from './dto/flight.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { FlightDetailsService } from './flight-details.service';
import { FlightsService } from './flights.service';

@ApiTags('Flights')
@Controller('flights')
export class FlightsController {
  constructor(
    private readonly flights: FlightsService,
    private readonly details: FlightDetailsService,
  ) {}

  @Post()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'FLT-03: Create a flight for my airline (assigned moderator)',
    description:
      "Departure and arrival are entered in each airport's local time and stored in UTC. The airline is taken from the moderator's assignment. Add cabins afterwards with POST /api/flights/{id}/cabins (FLT-04).",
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

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'FLT-17: Get flight details',
    description:
      'Airline, flight number, airports, UTC and local times, duration, each cabin with price, seats remaining and baggage allowance, and the airline policies. Public. Cancelled and Departed flights are shown with bookable=false (FLT-30).',
  })
  @ApiOkResponse({ type: FlightDetailsDto })
  @ApiStandardErrors(400, 404)
  findOne(@Param('id') id: string) {
    return this.details.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'FLT-05: Edit my flight airports or times (assigned moderator)',
    description:
      "Only Scheduled flights of the moderator's own airline. Airports are locked once the flight has a booking (409 AIRPORTS_LOCKED). A time change notifies passengers with Confirmed bookings.",
  })
  @ApiOkResponse({ type: FlightDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  update(@Param('id') id: string, @Body() dto: UpdateFlightDto, @CurrentUser() user: AuthUser) {
    return this.flights.update(id, user, dto);
  }

  @Post(':id/cabins')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'FLT-04: Add a cabin to my flight (assigned moderator)',
    description: 'Economy, Premium Economy, Business or First, each at most once per flight. Only Scheduled flights.',
  })
  @ApiCreatedResponse({ type: CabinDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  addCabin(@Param('id') id: string, @Body() dto: CreateCabinDto, @CurrentUser() user: AuthUser) {
    return this.flights.addCabin(id, user, dto);
  }

  @Patch(':id/cabins/:cabinId')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'FLT-05: Edit a cabin price, bags or seat count (assigned moderator)',
    description:
      "Seats can't go below the seats already booked or held (409 SEATS_BELOW_BOOKED). Price changes never touch existing bookings.",
  })
  @ApiOkResponse({ type: CabinDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  updateCabin(
    @Param('id') id: string,
    @Param('cabinId') cabinId: string,
    @Body() dto: UpdateCabinDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.flights.updateCabin(id, cabinId, user, dto);
  }
}