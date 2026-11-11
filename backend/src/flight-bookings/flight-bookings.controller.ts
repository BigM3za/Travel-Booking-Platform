import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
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
import { requireAuthUser } from './require-auth-user';

@ApiTags('Flight bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('flight-bookings')
export class FlightBookingsController {
  constructor(private readonly flightBookings: FlightBookingsService) {}

  @Post('hold')
  @ApiOperation({
    summary: 'FLT-22: Hold seats',
    description: 'Atomically holds every requested segment and creates a ten-minute pending-payment booking.',
  })
  @ApiCreatedResponse({ type: FlightBookingHoldResponseDto })
  @ApiStandardErrors(400, 401, 404, 409)
  hold(@Req() request: Request, @Body() dto: HoldFlightBookingDto) {
    return this.flightBookings.hold(requireAuthUser(request).id, dto);
  }

  @Post(':id/passengers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'FLT-19: Add passenger details',
    description: 'Stores or replaces passenger details and recalculates baggage pricing for an active hold.',
  })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiStandardErrors(400, 401, 404, 409)
  addPassengers(@Req() request: Request, @Param() params: BookingIdParamDto, @Body() dto: CompleteFlightBookingDto) {
    return this.flightBookings.addPassengers(requireAuthUser(request).id, params.id, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'FLT-25: List my flight bookings',
    description: 'Returns the owner’s bookings with A-36 grouping and shared pagination. Requires login.',
  })
  @ApiPaginatedResponse(FlightBookingListItemDto)
  @ApiStandardErrors(400, 401)
  list(@Req() request: Request, @Query() query: FlightBookingListQueryDto) {
    return this.flightBookings.listForUser(requireAuthUser(request).id, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'FLT-21: Get my flight booking summary',
    description: 'Returns the owner-facing summary. Another user receives the same 404 as a missing booking.',
  })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiStandardErrors(400, 401, 404)
  get(@Req() request: Request, @Param() params: BookingIdParamDto) {
    return this.flightBookings.getForUser(requireAuthUser(request).id, params.id);
  }
}
