import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { COOKIE_AUTH } from '../app.setup';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { requireAuthUser } from '../flight-bookings/require-auth-user';
import { CreateHotelBookingDto } from './dto/create-hotel-booking.dto';
import { HotelBookingIdParamDto, HotelBookingListQueryDto } from './dto/hotel-booking-query.dto';
import { HotelBookingsService } from './hotel-bookings.service';

@ApiTags('Hotel bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('hotel-bookings')
export class HotelBookingsController {
  constructor(private readonly hotelBookings: HotelBookingsService) {}

  @Post()
  @ApiOperation({ summary: 'HTL-16: Hold hotel rooms', description: 'Atomically reserves all requested rooms and nights for ten minutes as one Pending Payment reservation.' })
  @ApiCreatedResponse({ description: 'The pending payment reservation and its room snapshots.' })
  @ApiStandardErrors(400, 401, 404, 409)
  create(@Req() request: Request, @Body() dto: CreateHotelBookingDto) {
    return this.hotelBookings.create(requireAuthUser(request).id, dto);
  }

  @Get()
  @ApiOperation({ summary: 'HTL-20: List my hotel reservations', description: 'Lists the signed-in user’s reservations grouped as Upcoming, Past and Cancelled.' })
  @ApiOkResponse({ description: 'A paginated page of hotel reservations.' })
  @ApiStandardErrors(400, 401)
  list(@Req() request: Request, @Query() query: HotelBookingListQueryDto) {
    return this.hotelBookings.listForUser(requireAuthUser(request).id, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'HTL-17: Get my hotel reservation', description: 'Returns full details for the owner; another user receives the same 404 as a missing reservation.' })
  @ApiOkResponse({ description: 'The hotel reservation, including its snapshots and status.' })
  @ApiStandardErrors(400, 401, 404)
  get(@Req() request: Request, @Param() params: HotelBookingIdParamDto) {
    return this.hotelBookings.getForUser(requireAuthUser(request).id, params.id);
  }
}

@ApiTags('Hotel bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('hotels')
export class HotelReservationsController {
  constructor(private readonly hotelBookings: HotelBookingsService) {}

  @Get(':id/reservations')
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-22: List hotel reservations', description: 'Only the assigned moderator can view guest and stay details for their hotel.' })
  @ApiOkResponse({ description: 'Reservations for the selected hotel.' })
  @ApiStandardErrors(400, 401, 403, 404)
  list(@Param('id') hotelId: string, @Query() query: HotelBookingListQueryDto, @CurrentUser() user: AuthUser) {
    if (user.moderatorAssignment?.providerType !== ProviderType.HOTEL || user.moderatorAssignment.providerId !== hotelId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You can only view reservations for your assigned hotel.' });
    }
    return this.hotelBookings.listForHotel(hotelId, query);
  }
}
