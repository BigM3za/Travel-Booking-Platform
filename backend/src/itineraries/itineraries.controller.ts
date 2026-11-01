// Owner: Member 7. Itineraries & days controller: ITN-01, ITN-03, ITN-05, ITN-07, ITN-08, ITN-09, ITN-20.
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { COOKIE_AUTH } from '../app.setup';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  AddDayDto,
  CreateItineraryDto,
  DayParamDto,
  ItineraryIdParamDto,
  ReorderDayDto,
  UpdateDayDto,
  UpdateItineraryDto,
} from './dto/itinerary.dto';
import { CreateActivityDto } from './dto/activity.dto';
import { CreateBudgetEntryDto } from './dto/budget.dto';
import { CreateTransportCostDto } from './dto/transport-cost.dto';
import { ItineraryDto, ItineraryListItemDto } from './dto/itinerary-response.dto';
import { ItinerariesService } from './itineraries.service';
import { requireTraveller, requireUser } from './itinerary-access';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('itineraries')
export class ItinerariesController {
  constructor(private readonly itinerariesService: ItinerariesService) {}

  @Post()
  @ApiOperation({
    summary: 'ITN-01: Create an itinerary',
    description: 'Requires title (≤ 100 chars), ≥ 1 country, startDate (YYYY-MM-DD). Private by default.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403)
  create(@Req() request: Request, @Body() dto: CreateItineraryDto) {
    return this.itinerariesService.create(requireTraveller(request), dto);
  }

  @Get()
  @ApiOperation({
    summary: 'ITN-03: List my itineraries',
    description: 'Lists the authenticated user’s itineraries, most recently updated first. Paginated.',
  })
  @ApiPaginatedResponse(ItineraryListItemDto)
  @ApiStandardErrors(400, 401)
  listMine(@Req() request: Request, @Query() query: ListQueryDto) {
    return this.itinerariesService.listMine(requireUser(request), query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'ITN-03: View my itinerary with city groups',
    description: 'Returns the full itinerary details, derived day numbers/dates (A-44) and city groups (ITN-09).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  getMine(@Req() request: Request, @Param() params: ItineraryIdParamDto) {
    return this.itinerariesService.getMine(requireUser(request), params.id);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'ITN-01: Edit an itinerary or update visibility',
    description: 'Update title, countries, startDate or visibility (ITN-20: PUBLIC or PRIVATE).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  update(@Req() request: Request, @Param() params: ItineraryIdParamDto, @Body() dto: UpdateItineraryDto) {
    return this.itinerariesService.update(requireUser(request), params.id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'ITN-01: Delete an itinerary',
    description: 'Deletes the itinerary. Existing clones made by other users are unaffected.',
  })
  @ApiNoContentResponse({ description: 'Itinerary deleted successfully' })
  @ApiStandardErrors(400, 401, 404)
  remove(@Req() request: Request, @Param() params: ItineraryIdParamDto) {
    return this.itinerariesService.remove(requireUser(request), params.id);
  }

  @Post(':id/days')
  @ApiOperation({
    summary: 'ITN-05: Add a day to an itinerary',
    description: 'Adds a day with cityId and notes. Optional position (1 = first). At most 60 days.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404, 409)
  addDay(@Req() request: Request, @Param() params: ItineraryIdParamDto, @Body() dto: AddDayDto) {
    return this.itinerariesService.addDay(requireUser(request), params.id, dto);
  }

  // NOTE: /days/reorder MUST be declared before :dayId routes so 'reorder' is not captured as :dayId!
  @Patch(':id/days/reorder')
  @ApiOperation({
    summary: 'ITN-08: Reorder days in an itinerary',
    description: 'Moves a day to a new position. Day numbers, dates and city groups recalculate automatically (A-44).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  reorderDay(@Req() request: Request, @Param() params: ItineraryIdParamDto, @Body() dto: ReorderDayDto) {
    return this.itinerariesService.reorderDay(requireUser(request), params.id, dto);
  }

  @Patch(':id/days/:dayId')
  @ApiOperation({
    summary: 'ITN-05: Update an itinerary day',
    description: 'Updates a day’s cityId or notes.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  updateDay(@Req() request: Request, @Param() params: DayParamDto, @Body() dto: UpdateDayDto) {
    return this.itinerariesService.updateDay(requireUser(request), params.id, params.dayId, dto);
  }

  @Delete(':id/days/:dayId')
  @ApiOperation({
    summary: 'ITN-07: Delete an itinerary day',
    description: 'Deletes a day and its activities, budgets and transport costs. Remaining days renumber.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  removeDay(@Req() request: Request, @Param() params: DayParamDto) {
    return this.itinerariesService.removeDay(requireUser(request), params.id, params.dayId);
  }

  @Post(':id/days/:dayId/activities')
  @ApiOperation({
    summary: 'ITN-10: Add an activity to a day',
    description: 'Adds an activity with name, description, optional time (HH:mm) and optional cost.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  addActivity(
    @Req() request: Request,
    @Param() params: DayParamDto,
    @Body() dto: CreateActivityDto,
  ) {
    return this.itinerariesService.addActivity(requireUser(request), params.id, params.dayId, dto);
  }

  @Post(':id/days/:dayId/budgets')
  @ApiOperation({
    summary: 'ITN-14: Add a budget entry to a day',
    description: 'Adds a non-negative budget entry across FOOD, ACCOMMODATION, IN_CITY_TRANSPORT, ACTIVITIES.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  addBudget(
    @Req() request: Request,
    @Param() params: DayParamDto,
    @Body() dto: CreateBudgetEntryDto,
  ) {
    return this.itinerariesService.addBudget(requireUser(request), params.id, params.dayId, dto);
  }

  @Post(':id/transport-costs')
  @ApiOperation({
    summary: 'ITN-16: Add a transport cost',
    description: 'Adds an intercity transport cost (mode, fromCity, toCity, amount, currency, dayId).',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 404)
  addTransportCost(
    @Req() request: Request,
    @Param() params: ItineraryIdParamDto,
    @Body() dto: CreateTransportCostDto,
  ) {
    return this.itinerariesService.addTransportCost(requireUser(request), params.id, dto);
  }
}
