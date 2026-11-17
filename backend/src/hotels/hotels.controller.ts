/// <reference types="multer" />
// Owner: Member 5. HTL-01 hotel profile and photos, HTL-02 hotel details, HTL-09/HTL-10 policies.
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { AssignedProvider, CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Public } from '../common/decorators/public.decorator';
import { ProviderType, Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { ApiImageUpload, ImageUploadInterceptor } from '../uploads/image-upload';
import { CreateHotelDto, HotelDto, SetHotelPoliciesDto, UpdateHotelDto } from './dto/hotel.dto';
import { HotelIdParamDto, HotelImageParamsDto } from './dto/params.dto';
import { RoomDto } from './dto/room.dto';
import { HotelsService } from './hotels.service';

class HotelDetailsDto extends HotelDto {
  @ApiProperty({
    type: [RoomDto],
    description: 'Active rooms. Admins and the hotel moderator also see deactivated rooms.',
  })
  rooms: RoomDto[];
}

@ApiTags('Hotels')
@Controller('hotels')
export class HotelsController {
  constructor(private readonly hotels: HotelsService) {}

  @Post()
  @Roles(Role.ADMIN)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'HTL-01: Create a hotel (admin)',
    description:
      'cityId and countryCode come from GET /api/cities and GET /api/countries, and the city must be in that country. Check-in/out default to 14:00/12:00 with no refund tiers until the moderator sets the policies.',
  })
  @ApiCreatedResponse({ type: HotelDto })
  @ApiStandardErrors(400, 401, 403)
  create(@Body() dto: CreateHotelDto) {
    return this.hotels.create(dto);
  }

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'HTL-02: Hotel details',
    description:
      'Profile, photos, amenities, check-in/out times, cancellation tiers, average rating and rooms. A deactivated hotel is 404 except for admins and its moderator.',
  })
  @ApiOkResponse({ type: HotelDetailsDto })
  @ApiStandardErrors(400, 404)
  findOne(@Param() { id }: HotelIdParamDto, @CurrentUser() user?: AuthUser) {
    return this.hotels.findDetails(id, user);
  }

  @Patch(':id')
  @Roles(Role.HOTEL_MODERATOR)
  @AssignedProvider(ProviderType.HOTEL)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'HTL-01: Edit my hotel profile (assigned moderator)',
    description: 'Any of: name, address, cityId + countryCode (reference data), description, starClass, amenities.',
  })
  @ApiOkResponse({ type: HotelDto })
  @ApiStandardErrors(400, 401, 403, 404)
  update(@Param() { id }: HotelIdParamDto, @Body() dto: UpdateHotelDto) {
    return this.hotels.update(id, dto);
  }

  @Post(':id/images')
  @Roles(Role.HOTEL_MODERATOR)
  @AssignedProvider(ProviderType.HOTEL)
  @UseInterceptors(ImageUploadInterceptor)
  @ApiImageUpload()
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'HTL-01: Add a photo to my hotel (assigned moderator)',
    description:
      'GEN-08: JPG or PNG, at most 5 MB, in the "image" form field. At most 5 photos per hotel (409 IMAGE_LIMIT_REACHED).',
  })
  @ApiCreatedResponse({ type: HotelDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  addImage(@Param() { id }: HotelIdParamDto, @UploadedFile() file: Express.Multer.File | undefined) {
    return this.hotels.addImage(id, file);
  }

  @Delete(':id/images/:imageId')
  @Roles(Role.HOTEL_MODERATOR)
  @AssignedProvider(ProviderType.HOTEL)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({ summary: 'HTL-01: Delete a photo of my hotel (assigned moderator)' })
  @ApiOkResponse({ type: HotelDto })
  @ApiStandardErrors(400, 401, 403, 404)
  removeImage(@Param() { id, imageId }: HotelImageParamsDto) {
    return this.hotels.removeImage(id, imageId);
  }

  @Put(':id/policies')
  @Roles(Role.HOTEL_MODERATOR)
  @AssignedProvider(ProviderType.HOTEL)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'HTL-09, HTL-10: Set my hotel check-in/out times and cancellation tiers (assigned moderator)',
    description:
      'Replaces the whole policy. Each daysBefore threshold must be unique (400 DUPLICATE_TIER_THRESHOLD). Existing reservations keep the policy copied when they were made.',
  })
  @ApiOkResponse({ type: HotelDto })
  @ApiStandardErrors(400, 401, 403, 404)
  setPolicies(@Param() { id }: HotelIdParamDto, @Body() dto: SetHotelPoliciesDto) {
    return this.hotels.setPolicies(id, dto);
  }
}
