// Owner: Member 3. ITN-26: GET /api/itineraries/:id/flights.
// The path is under /api/itineraries, but the endpoint belongs to Member 3 (traceability.md).
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { ItineraryFlightsParamDto, ItineraryFlightsQueryDto } from './dto/itinerary-flights.dto';
import { ItineraryFlightsService } from './itinerary-flights.service';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('itineraries')
export class ItineraryFlightsController {
  constructor(private readonly itineraryFlights: ItineraryFlightsService) {}

  @Get(':id/flights')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-26: Flights to the first day city of my itinerary',
    description:
      "Searches from the airport 'from' to every airport in the city of day 1 (an airport equal to 'from' is skipped), using the same search as GET /api/flights/search. The outbound date defaults to the itinerary start date. For a round trip (tripType=ROUND_TRIP or a returnDate) the return date defaults to the date of the last day. The response has one entry per destination airport; page and limit apply inside each entry. Only the itinerary owner (others get 404).",
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        itineraryId: { type: 'string', example: '6720f1c2a1b2c3d4e5f60740' },
        cityId: { type: 'string', example: 'cairo' },
        tripType: { type: 'string', example: 'ROUND_TRIP' },
        departureDate: { type: 'string', example: '2030-06-10' },
        returnDate: { type: 'string', nullable: true, example: '2030-06-17' },
        destinations: {
          type: 'array',
          items: {
            type: 'object',
            description: 'airport + the FLT-11 response (tripType, outbound, return)',
          },
        },
      },
    },
  })
  @ApiStandardErrors(400, 401, 403, 404)
  flights(
    @Param() { id }: ItineraryFlightsParamDto,
    @Query() query: ItineraryFlightsQueryDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.itineraryFlights.search(id, user, query);
  }
}