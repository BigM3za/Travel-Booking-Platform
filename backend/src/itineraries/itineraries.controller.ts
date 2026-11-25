// Owner: Member 7. Itineraries controller: ITN-01 to ITN-21.
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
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
import { Roles } from '../accounts/decorators/access.decorators';
import { Public } from '../common/decorators/public.decorator';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { Role } from '../common/enums';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  AddDayDto,
  BudgetSummaryQueryDto,
  CreateItineraryDto,
  DayParamDto,
  ItineraryIdParamDto,
  PublicItinerarySearchQueryDto,
  ReorderDayDto,
  UpdateDayDto,
  UpdateItineraryDto,
} from './dto/itinerary.dto';
import { CreateActivityDto } from './dto/activity.dto';
import { CreateBudgetEntryDto } from './dto/budget.dto';
import { CreateTransportCostDto } from './dto/transport-cost.dto';
import {
  BudgetSummaryDto,
  ItineraryDto,
  ItineraryListItemDto,
  PublicItineraryDetailDto,
  PublicItineraryListItemDto,
} from './dto/itinerary-response.dto';
import { ItinerariesService } from './itineraries.service';
import { optionalUser, requireUser } from './itinerary-access';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('itineraries')
export class ItinerariesController {
  constructor(private readonly itinerariesService: ItinerariesService) {}

  @Post()
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-01: Create an itinerary',
    description: 'Requires title (≤ 100 chars), ≥ 1 country, startDate (YYYY-MM-DD). Private by default.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403)
  create(@Req() request: Request, @Body() dto: CreateItineraryDto) {
    return this.itinerariesService.create(requireUser(request), dto);
  }

  @Get()
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-03: List my itineraries',
    description: 'Lists the authenticated user’s itineraries, most recently updated first. Paginated.',
  })
  @ApiPaginatedResponse(ItineraryListItemDto)
  @ApiStandardErrors(400, 401, 403)
  listMine(@Req() request: Request, @Query() query: ListQueryDto) {
    return this.itinerariesService.listMine(requireUser(request), query);
  }

  // NOTE: Public routes must be declared before ':id' routes to avoid param collision!
  @Public()
  @Get('public/search')
  @ApiOperation({
    summary: 'ITN-21: Search public itineraries',
    description: 'Keyword search (title, country, city) and filters by duration and destination. Paginated.',
  })
  @ApiPaginatedResponse(PublicItineraryListItemDto)
  @ApiStandardErrors(400)
  searchPublic(@Query() query: PublicItinerarySearchQueryDto) {
    return this.itinerariesService.searchPublic(query);
  }

  @Public()
  @Get('public/:id')
  @ApiOperation({
    summary: 'ITN-21: View a public itinerary',
    description: 'Read-only view of a public itinerary with author, days, activities and budgets.',
  })
  @ApiOkResponse({ type: PublicItineraryDetailDto })
  @ApiStandardErrors(400, 404)
  getPublic(@Req() request: Request, @Param() params: ItineraryIdParamDto) {
    return this.itinerariesService.getPublic(params.id, optionalUser(request));
  }

  @Get(':id/budget-summary')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-18: Get itinerary budget summary with currency conversion',
    description:
      'Converts all budget items into the user’s preferred currency (or ?currency=). Shows breakdown by category, day, city group and overall total.',
  })
  @ApiOkResponse({ type: BudgetSummaryDto })
  @ApiStandardErrors(400, 401, 403, 404, 422, 503)
  getBudgetSummary(
    @Req() request: Request,
    @Param() params: ItineraryIdParamDto,
    @Query() query: BudgetSummaryQueryDto,
  ) {
    return this.itinerariesService.getBudgetSummary(requireUser(request), params.id, query.currency);
  }

  @Post(':id/clone')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-21: Clone a public itinerary',
    description:
      'Creates an independent private copy with all days, activities and budgets. Preserves attribution to the original author (A-31).',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  clone(@Req() request: Request, @Param() params: ItineraryIdParamDto) {
    return this.itinerariesService.clone(requireUser(request), params.id);
  }

  @Get(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-03: View my itinerary with city groups',
    description: 'Returns the full itinerary details, derived day numbers/dates (A-44) and city groups (ITN-09).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  getMine(@Req() request: Request, @Param() params: ItineraryIdParamDto) {
    return this.itinerariesService.getMine(requireUser(request), params.id);
  }

  @Patch(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-01: Edit an itinerary or update visibility',
    description: 'Update title, countries, startDate or visibility (ITN-20: PUBLIC or PRIVATE).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  update(@Req() request: Request, @Param() params: ItineraryIdParamDto, @Body() dto: UpdateItineraryDto) {
    return this.itinerariesService.update(requireUser(request), params.id, dto);
  }

  @Delete(':id')
  @Roles(Role.USER)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'ITN-01: Delete an itinerary',
    description: 'Deletes the itinerary. Existing clones made by other users are unaffected.',
  })
  @ApiNoContentResponse({ description: 'Itinerary deleted successfully' })
  @ApiStandardErrors(400, 401, 403, 404)
  remove(@Req() request: Request, @Param() params: ItineraryIdParamDto) {
    return this.itinerariesService.remove(requireUser(request), params.id);
  }

  @Post(':id/days')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-05: Add a day to an itinerary',
    description: 'Adds a day with cityId and notes. Optional position (1 = first). At most 60 days.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  addDay(@Req() request: Request, @Param() params: ItineraryIdParamDto, @Body() dto: AddDayDto) {
    return this.itinerariesService.addDay(requireUser(request), params.id, dto);
  }

  // NOTE: /days/reorder MUST be declared before :dayId routes so 'reorder' is not captured as :dayId!
  @Patch(':id/days/reorder')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-08: Reorder days in an itinerary',
    description: 'Moves a day to a new position. Day numbers, dates and city groups recalculate automatically (A-44).',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  reorderDay(@Req() request: Request, @Param() params: ItineraryIdParamDto, @Body() dto: ReorderDayDto) {
    return this.itinerariesService.reorderDay(requireUser(request), params.id, dto);
  }

  @Patch(':id/days/:dayId')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-05: Update an itinerary day',
    description: 'Updates a day’s cityId or notes.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  updateDay(@Req() request: Request, @Param() params: DayParamDto, @Body() dto: UpdateDayDto) {
    return this.itinerariesService.updateDay(requireUser(request), params.id, params.dayId, dto);
  }

  @Delete(':id/days/:dayId')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-07: Delete an itinerary day',
    description: 'Deletes a day and its activities, budgets and transport costs. Remaining days renumber.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  removeDay(@Req() request: Request, @Param() params: DayParamDto) {
    return this.itinerariesService.removeDay(requireUser(request), params.id, params.dayId);
  }

  @Post(':id/days/:dayId/activities')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-10: Add an activity to a day',
    description: 'Adds an activity with name, description, optional time (HH:mm) and optional cost.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  addActivity(
    @Req() request: Request,
    @Param() params: DayParamDto,
    @Body() dto: CreateActivityDto,
  ) {
    return this.itinerariesService.addActivity(requireUser(request), params.id, params.dayId, dto);
  }

  @Post(':id/days/:dayId/budgets')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-14: Add a budget entry to a day',
    description: 'Adds a non-negative budget entry across FOOD, ACCOMMODATION, IN_CITY_TRANSPORT, ACTIVITIES.',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  addBudget(
    @Req() request: Request,
    @Param() params: DayParamDto,
    @Body() dto: CreateBudgetEntryDto,
  ) {
    return this.itinerariesService.addBudget(requireUser(request), params.id, params.dayId, dto);
  }

  @Post(':id/transport-costs')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-16: Add a transport cost',
    description: 'Adds an intercity transport cost (mode, fromCity, toCity, amount, currency, dayId).',
  })
  @ApiCreatedResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  addTransportCost(
    @Req() request: Request,
    @Param() params: ItineraryIdParamDto,
    @Body() dto: CreateTransportCostDto,
  ) {
    return this.itinerariesService.addTransportCost(requireUser(request), params.id, dto);
  }
}
