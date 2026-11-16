// Owner: Member 5. HTL-03 add a room, HTL-05 edit a room.
import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AssignedProvider, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { HotelIdParamDto, RoomParamsDto } from './dto/params.dto';
import { CreateRoomDto, RoomDto, UpdateRoomDto } from './dto/room.dto';
import { RoomsService } from './rooms.service';

@ApiTags('Hotel rooms')
@ApiCookieAuth(COOKIE_AUTH)
@Roles(Role.HOTEL_MODERATOR)
@AssignedProvider(ProviderType.HOTEL)
@Controller('hotels/:id/rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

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
    summary: 'HTL-05: Edit a room in my hotel (assigned moderator)',
    description: 'Beds, max occupancy and price per night. Existing reservations keep the price they were made at.',
  })
  @ApiOkResponse({ type: RoomDto })
  @ApiStandardErrors(400, 401, 403, 404)
  update(@Param() { id, roomId }: RoomParamsDto, @Body() dto: UpdateRoomDto) {
    return this.rooms.update(id, roomId, dto);
  }
}
