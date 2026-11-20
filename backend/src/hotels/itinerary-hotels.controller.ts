// Owner: Member 5. ITN-25: hotels for one city group of my itinerary, reusing hotel search (HTL-11, HTL-12).
// The path is under /api/itineraries (PDF §8.8), but the endpoint belongs to Member 5 (traceability.md).
import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiExtraModels, ApiOkResponse, ApiOperation, ApiTags, getSchemaPath } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { ItineraryIdParamDto } from './dto/params.dto';
import { HotelSearchResultDto, ItineraryHotelsQueryDto } from './dto/search.dto';
import { HotelSearchService } from './hotel-search.service';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('itineraries')
export class ItineraryHotelsController {
  constructor(private readonly search: HotelSearchService) {}

  @Get(':id/hotels')
  @Roles(Role.USER)
  @ApiExtraModels(HotelSearchResultDto)
  @ApiOperation({
    summary: 'ITN-25: Hotels for a city group of my itinerary',
    description:
      "group = the city group number (1 = first) from the itinerary's cityGroups. Check-in is the group's first day and check-out the day after its last day. guests, rooms, price and rating filters, sort and pagination work as in GET /api/hotels/search. Only the itinerary owner (others get 404).",
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      properties: {
        group: {
          type: 'object',
          example: {
            number: 1,
            cityId: 'cairo',
            firstDay: 1,
            lastDay: 3,
            dayCount: 3,
            startDate: '2026-12-10',
            endDate: '2026-12-12',
          },
        },
        checkIn: { type: 'string', example: '2026-12-10' },
        checkOut: { type: 'string', example: '2026-12-13' },
        items: { type: 'array', items: { $ref: getSchemaPath(HotelSearchResultDto) } },
        page: { type: 'number', example: 1 },
        limit: { type: 'number', example: 10 },
        total: { type: 'number', example: 2 },
        totalPages: { type: 'number', example: 1 },
      },
    },
  })
  @ApiStandardErrors(400, 401, 403, 404)
  hotels(@Param() { id }: ItineraryIdParamDto, @Query() query: ItineraryHotelsQueryDto, @CurrentUser() user: AuthUser) {
    return this.search.searchForItinerary(id, user, query);
  }
}
