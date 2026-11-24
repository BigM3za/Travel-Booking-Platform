// Owner: Member 7. Budgets controller: ITN-14.
import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { COOKIE_AUTH } from '../app.setup';
import { Roles } from '../accounts/decorators/access.decorators';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { BudgetIdParamDto, UpdateBudgetEntryDto } from './dto/budget.dto';
import { ItineraryDto } from './dto/itinerary-response.dto';
import { ItinerariesService } from './itineraries.service';
import { requireUser } from './itinerary-access';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('budgets')
export class BudgetsController {
  constructor(private readonly itinerariesService: ItinerariesService) {}

  @Patch(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-14: Update a budget entry',
    description: 'Update category, amount, currency or description of a daily budget entry.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  updateBudget(
    @Req() request: Request,
    @Param() params: BudgetIdParamDto,
    @Body() dto: UpdateBudgetEntryDto,
  ) {
    return this.itinerariesService.updateBudget(requireUser(request), params.id, dto);
  }

  @Delete(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-14: Delete a budget entry',
    description: 'Deletes a daily budget entry from the itinerary.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  removeBudget(@Req() request: Request, @Param() params: BudgetIdParamDto) {
    return this.itinerariesService.removeBudget(requireUser(request), params.id);
  }
}
