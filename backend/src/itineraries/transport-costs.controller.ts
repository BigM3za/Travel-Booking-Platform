// Owner: Member 7. Transport costs controller: ITN-16, A-47.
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
import { ItineraryDto } from './dto/itinerary-response.dto';
import { TransportCostIdParamDto, UpdateTransportCostDto } from './dto/transport-cost.dto';
import { ItinerariesService } from './itineraries.service';
import { requireUser } from './itinerary-access';

@ApiTags('Itineraries')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('transport-costs')
export class TransportCostsController {
  constructor(private readonly itinerariesService: ItinerariesService) {}

  @Patch(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-16: Update a transport cost',
    description: 'Update mode, from/to city, amount, currency or day.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  updateTransportCost(
    @Req() request: Request,
    @Param() params: TransportCostIdParamDto,
    @Body() dto: UpdateTransportCostDto,
  ) {
    return this.itinerariesService.updateTransportCost(requireUser(request), params.id, dto);
  }

  @Delete(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'ITN-16: Delete a transport cost',
    description: 'Deletes a transport cost from the itinerary.',
  })
  @ApiOkResponse({ type: ItineraryDto })
  @ApiStandardErrors(400, 401, 403, 404)
  removeTransportCost(@Req() request: Request, @Param() params: TransportCostIdParamDto) {
    return this.itinerariesService.removeTransportCost(requireUser(request), params.id);
  }
}
