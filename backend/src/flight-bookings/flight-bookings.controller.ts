import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { Role } from '../common/enums';
import type { AuthUser } from '../common/auth/auth-user';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { COOKIE_AUTH } from '../app.setup';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  BookingIdParamDto,
  CompleteFlightBookingDto,
  FlightBookingDetailDto,
  FlightBookingHoldResponseDto,
  FlightBookingListItemDto,
  FlightBookingListQueryDto,
  HoldFlightBookingDto,
} from './dto/flight-booking.dto';
import { FlightBookingsService } from './flight-bookings.service';

@ApiTags('Flight bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly flightBookings: FlightBookingsService) {}

  @Post('hold')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-22: Hold seats',
    description: 'Atomically holds every requested segment and creates a ten-minute pending-payment booking.',
  })
  @ApiCreatedResponse({ type: FlightBookingHoldResponseDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  hold(@CurrentUser() user: AuthUser, @Body() dto: HoldFlightBookingDto) {
    return this.flightBookings.hold(user.id, dto);
  }

  @Post(':id/passengers')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-19: Add passenger details',
    description: 'Stores or replaces passenger details and recalculates baggage pricing for an active hold.',
  })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  addPassengers(
    @CurrentUser() user: AuthUser,
    @Param() params: BookingIdParamDto,
    @Body() dto: CompleteFlightBookingDto,
  ) {
    return this.flightBookings.addPassengers(user.id, params.id, dto);
  }

  @Get()
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-25: List my flight bookings',
    description: 'Returns the owner’s bookings with A-36 grouping and shared pagination. Requires login.',
  })
  @ApiPaginatedResponse(FlightBookingListItemDto)
  @ApiStandardErrors(400, 401, 403)
  list(@CurrentUser() user: AuthUser, @Query() query: FlightBookingListQueryDto) {
    return this.flightBookings.listForUser(user.id, query);
  }

  @Get(':id')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-21: Get my flight booking summary',
    description: 'Returns the owner-facing summary. Another user receives the same 404 as a missing booking.',
  })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiStandardErrors(400, 401, 403, 404)
  get(@CurrentUser() user: AuthUser, @Param() params: BookingIdParamDto) {
    return this.flightBookings.getForUser(user.id, params.id);
  }
}
