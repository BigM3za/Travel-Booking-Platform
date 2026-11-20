import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { Role } from '../common/enums';
import type { AuthUser } from '../common/auth/auth-user';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { COOKIE_AUTH } from '../app.setup';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import {
  BookingIdParamDto,
  CancelFlightBookingDto,
  CompleteFlightBookingDto,
  FlightBookingCancellationResponseDto,
  FlightBookingDetailDto,
  FlightBookingHoldResponseDto,
  FlightBookingListItemDto,
  FlightBookingListQueryDto,
  HoldFlightBookingDto,
} from './dto/flight-booking.dto';
import { FlightBookingsService } from './flight-bookings.service';
import {
  FlightModeratorBookingListQueryDto,
  FlightModeratorBookingsResponseDto,
} from './dto/flight-moderator-booking.dto';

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

  @Post()
  @HttpCode(HttpStatus.OK)
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-19: Add passenger details',
    description: 'Stores or replaces passenger details and recalculates baggage pricing for an active hold.',
  })
  @ApiOkResponse({ type: FlightBookingDetailDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  addPassengers(@CurrentUser() user: AuthUser, @Body() dto: CompleteFlightBookingDto) {
    return this.flightBookings.addPassengers(user.id, dto);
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

  @Get(':id/e-ticket')
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-23: Download my flight e-ticket',
    description: 'Returns a PDF ticket for a confirmed or completed booking, with local and UTC flight times.',
  })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF e-ticket.', schema: { type: 'string', format: 'binary' } })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  async eTicket(@CurrentUser() user: AuthUser, @Param() params: BookingIdParamDto, @Res() response: Response) {
    const ticket = await this.flightBookings.getETicketForUser(user.id, params.id);
    response
      .status(HttpStatus.OK)
      .setHeader('Content-Type', 'application/pdf')
      .setHeader('Content-Disposition', `attachment; filename="${ticket.filename}"`)
      .send(ticket.content);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.USER)
  @ApiOperation({
    summary: 'FLT-26: Preview or confirm my flight booking cancellation',
    description:
      'Preview with confirm=false. Confirm with confirm=true and the exact refund amount and percent from the preview.',
  })
  @ApiOkResponse({ type: FlightBookingCancellationResponseDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  cancel(@CurrentUser() user: AuthUser, @Param() params: BookingIdParamDto, @Body() dto: CancelFlightBookingDto) {
    return this.flightBookings.cancelForUser(user.id, params.id, dto);
  }
}

@ApiTags('Flight bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('flights')
export class FlightReservationsController {
  constructor(private readonly flightBookings: FlightBookingsService) {}

  @Get(':id/bookings')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({
    summary: 'FLT-29: View flight bookings',
    description:
      'Lists confirmed, completed and cancelled bookings for a flight owned by the assigned airline moderator.',
  })
  @ApiOkResponse({ type: FlightModeratorBookingsResponseDto })
  @ApiStandardErrors(400, 401, 403, 404)
  list(
    @CurrentUser() user: AuthUser,
    @Param() params: BookingIdParamDto,
    @Query() query: FlightModeratorBookingListQueryDto,
  ) {
    return this.flightBookings.listForFlight(user, params.id, query);
  }

  @Get(':id/passengers/export')
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({
    summary: 'FLT-29: Export flight passenger list',
    description: 'Exports confirmed, completed and cancelled passengers for a flight as CSV without document numbers.',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV passenger list.', schema: { type: 'string' } })
  @ApiStandardErrors(400, 401, 403, 404)
  async export(@CurrentUser() user: AuthUser, @Param() params: BookingIdParamDto, @Res() response: Response) {
    const csv = await this.flightBookings.exportPassengers(user, params.id);
    response
      .status(HttpStatus.OK)
      .setHeader('Content-Type', 'text/csv; charset=utf-8')
      .setHeader('Content-Disposition', `attachment; filename="flight-${params.id}-passengers.csv"`)
      .send(csv);
  }
}
