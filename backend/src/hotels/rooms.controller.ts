// Owner: Member 5. HTL-03 add a room, HTL-05 edit a room and its availability, HTL-04 add availability,
// HTL-06 block dates, deactivate or delete a room.
import { Body, Controller, Delete, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { AssignedProvider, CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { AddAvailabilityRangeDto, BlockResultDto, UpdateAvailabilityDto } from './dto/availability.dto';
import { HotelIdParamDto, RoomParamsDto } from './dto/params.dto';
import { CreateRoomDto, RoomDto, UpdateRoomDto } from './dto/room.dto';
import { RoomAvailabilityService } from './room-availability.service';
import { RoomsService } from './rooms.service';

@ApiTags('Hotel rooms')
@ApiCookieAuth(COOKIE_AUTH)
@Roles(Role.HOTEL_MODERATOR)
@AssignedProvider(ProviderType.HOTEL)
@Controller('hotels/:id/rooms')
export class RoomsController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly availability: RoomAvailabilityService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'HTL-03: Add a room to my hotel (assigned moderator)',
    description:
      'The name/number is unique within the hotel (409 ROOM_NAME_TAKEN). A new room has no bookable dates until availability is added (A-24).',
  })
  @ApiCreatedResponse({ type: RoomDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  create(@Param() { id }: HotelIdParamDto, @Body() dto: CreateRoomDto) {
    return this.rooms.create(id, dto);
  }

  @Patch(':roomId')
  @ApiOperation({
    summary: 'HTL-05, HTL-06: Edit, deactivate or reactivate a room in my hotel (assigned moderator)',
    description:
      'Beds, max occupancy and price per night; existing reservations keep the price they were made at. isActive: false deactivates the room (hidden from search) and is refused with 409 ROOM_HAS_RESERVATIONS while it has a Confirmed or Pending Payment reservation from today on.',
  })
  @ApiOkResponse({ type: RoomDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  update(@Param() { id, roomId }: RoomParamsDto, @Body() dto: UpdateRoomDto, @CurrentUser() user: AuthUser) {
    return this.rooms.update(id, roomId, dto, user);
  }

  @Delete(':roomId')
  @HttpCode(204)
  @ApiOperation({
    summary: 'HTL-06: Delete a room that was never reserved (assigned moderator)',
    description:
      'Only rooms that were never part of any reservation, in any state, can be deleted (A-25). Otherwise 409 ROOM_HAS_BEEN_RESERVED: deactivate it instead.',
  })
  @ApiNoContentResponse({ description: 'Deleted, with its blocks.' })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  async remove(@Param() { id, roomId }: RoomParamsDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.rooms.remove(id, roomId, user);
  }

  @Post(':roomId/availability')
  @ApiOperation({
    summary: 'HTL-04: Add a bookable date range to a room (assigned moderator)',
    description:
      'startDate is the first bookable night and endDate the day after the last one (like check-in/check-out). Ranges must not overlap (409 RANGE_OVERLAP). A range that touches another one is merged with it (A-502).',
  })
  @ApiCreatedResponse({ type: RoomDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  addRange(@Param() { id, roomId }: RoomParamsDto, @Body() dto: AddAvailabilityRangeDto) {
    return this.availability.addRange(id, roomId, dto);
  }

  @Patch(':roomId/availability')
  @ApiExtraModels(RoomDto, BlockResultDto)
  @ApiOperation({
    summary: 'HTL-05, HTL-06: Edit or remove a range, or block or unblock dates (assigned moderator)',
    description: [
      'UPDATE_RANGE {rangeId, startDate, endDate} and REMOVE_RANGE {rangeId}: refused with 409 RANGE_HAS_RESERVATIONS if a night taken out of availability has a Confirmed or Pending Payment reservation, and 409 RANGE_OVERLAP if the new dates overlap another range. Returns the room.',
      'BLOCK {startDate, endDate}: refused with 409 DATES_NOT_FREE if any night is booked, held or already blocked; nothing is blocked then. Returns the blockId.',
      'UNBLOCK {blockId}: lifts that block.',
    ].join('\n\n'),
  })
  @ApiOkResponse({
    schema: {
      oneOf: [
        { $ref: getSchemaPath(RoomDto) },
        { $ref: getSchemaPath(BlockResultDto) },
        { type: 'object', properties: { blockId: { type: 'string' }, nightsReleased: { type: 'number' } } },
      ],
    },
  })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  updateAvailability(
    @Param() { id, roomId }: RoomParamsDto,
    @Body() dto: UpdateAvailabilityDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.availability.update(id, roomId, dto, user);
  }
}
