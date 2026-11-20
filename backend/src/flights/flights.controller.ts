// Owner: Member 3. FLT-03 flights, FLT-06 cancel, FLT-11/12/15 search, FLT-17 details, FLT-05 edit, FLT-04/FLT-05 cabins.
// IMPORTANT: GET /flights/search must stay ABOVE GET /flights/:id.
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Public } from '../common/decorators/public.decorator';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { CabinDto, CreateCabinDto, UpdateCabinDto } from './dto/cabin.dto';
import { CancelFlightResponseDto } from './dto/cancel-flight.dto';
import { FlightDetailsDto } from './dto/flight-details.dto';
import { FlightSearchQueryDto, FlightSearchResponseDto } from './dto/flight-search.dto';
import { CreateFlightDto, FlightDto } from './dto/flight.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { FlightCancellationService } from './flight-cancellation.service';
import { FlightDetailsService } from './flight-details.service';
import { FlightSearchService } from './flight-search.service';
import { FlightsService } from './flights.service';

@ApiTags('Flights')
@Controller('flights')
export class FlightsController {
  constructor(
    private readonly flights: FlightsService,
    private readonly details: FlightDetailsService,
    private readonly searchService: FlightSearchService,
    private readonly cancellation: FlightCancellationService,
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

  @Get('search')
  @Public()
  @ApiOperation({
    summary: 'FLT-11, FLT-12, GEN-06: Search flights (one-way or round trip, party pricing, filters and sorting; local and UTC times)',
    description:
      'Scheduled flights of active airlines with enough seats (adults + children; infants take no seat). departureDate is the local date at the departure airport. Add returnDate for a round trip: the response then has "outbound" and "return" lists (FLT-12a). Optional cabinClass (FLT-12c), inclusive minPrice/maxPrice for the whole party (FLT-15, 400 if min > max) and sort=price|duration|departure (prefix - for descending, e.g. -price; anything else is 400 INVALID_SORT), with page and limit (default 10, max 50). An empty result is 200 with items: [].',
  })
  @ApiOkResponse({ type: FlightSearchResponseDto })
  @ApiStandardErrors(400)
  search(@Query() query: FlightSearchQueryDto) {
    return this.searchService.search(query);
  }

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'FLT-17, GEN-06: Get flight details (local and UTC times)',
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

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'FLT-06: Cancel my flight (assigned moderator)',
    description:
      "Only Scheduled flights of the moderator's own airline. Pending Payment bookings expire and release their seats. Confirmed bookings are cancelled with a 100% refund through Member 6. Passengers get a FLIGHT_CANCELLED notification and a FLIGHT_CANCELLED audit entry is written.",
  })
  @ApiOkResponse({ type: CancelFlightResponseDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.cancellation.cancel(id, user);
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