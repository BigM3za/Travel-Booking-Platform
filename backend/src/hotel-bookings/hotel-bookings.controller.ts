import { Body, Controller, ForbiddenException, Get, Param, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { COOKIE_AUTH } from '../app.setup';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType, Role } from '../common/enums';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import { CreateHotelBookingDto } from './dto/create-hotel-booking.dto';
import { HotelBookingIdParamDto, HotelBookingListQueryDto } from './dto/hotel-booking-query.dto';
import { HotelBookingDetailDto, HotelBookingDto, HotelBookingListItemDto, HotelReservationItemDto } from './dto/hotel-booking-response.dto';
import { HotelBookingsService } from './hotel-bookings.service';

@ApiTags('Hotel bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('hotel-bookings')
export class HotelBookingsController {
  constructor(private readonly hotelBookings: HotelBookingsService) {}

  @Post()
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-16, HTL-18: Hold hotel rooms (all rooms in one transaction, held for 10 minutes)', description: 'Atomically reserves all requested rooms and nights for ten minutes as one Pending Payment reservation.' })
  @ApiCreatedResponse({ type: HotelBookingDto, description: 'The pending payment reservation and its room snapshots.' })
  @ApiStandardErrors(400, 401, 404, 409)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateHotelBookingDto) {
    return this.hotelBookings.create(user.id, dto);
  }

  @Get()
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-20: List my hotel reservations', description: 'Lists the signed-in user’s reservations grouped as Upcoming, Past and Cancelled.' })
  @ApiPaginatedResponse(HotelBookingListItemDto, 'A paginated page of hotel reservations.')
  @ApiStandardErrors(400, 401)
  list(@CurrentUser() user: AuthUser, @Query() query: HotelBookingListQueryDto) {
    return this.hotelBookings.listForUser(user.id, query);
  }

  @Get(':id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'HTL-17, PAY-03: Get my hotel reservation', description: 'Returns full details for the owner; another user receives the same 404 as a missing reservation.' })
  @ApiOkResponse({ type: HotelBookingDetailDto, description: 'The hotel reservation with its snapshots, status, latest payment and latest refund (PAY-03).' })
  @ApiStandardErrors(400, 401, 404)
  get(@CurrentUser() user: AuthUser, @Param() params: HotelBookingIdParamDto) {
    return this.hotelBookings.getForUser(user.id, params.id);
  }
}

@ApiTags('Hotel bookings')
@ApiCookieAuth(COOKIE_AUTH)
@Controller('hotels')
export class HotelReservationsController {
  constructor(private readonly hotelBookings: HotelBookingsService) {}

  @Get(':id/reservations')
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-22: List hotel reservations', description: 'Only the assigned moderator can view guest and stay details for their hotel. Each reservation includes the guest’s name (not their email).' })
  @ApiPaginatedResponse(HotelReservationItemDto, 'A paginated page of reservations for the selected hotel, with each guest’s name.')
  @ApiStandardErrors(400, 401, 403, 404)
  list(@Param('id') hotelId: string, @Query() query: HotelBookingListQueryDto, @CurrentUser() user: AuthUser) {
    if (user.moderatorAssignment?.providerType !== ProviderType.HOTEL || user.moderatorAssignment.providerId !== hotelId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You can only view reservations for your assigned hotel.' });
    }
    return this.hotelBookings.listForHotel(hotelId, query);
  }
}
