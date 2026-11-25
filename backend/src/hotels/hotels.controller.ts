/// <reference types="multer" />
// Owner: Member 5. HTL-01 hotel profile and photos, HTL-02 hotel details, HTL-09/HTL-10 policies,
// HTL-11/HTL-12 search, HTL-15 available rooms, HTL-08 room status view, HTL-24 reviews.
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { ApiCookieAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { AssignedProvider, CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Public } from '../common/decorators/public.decorator';
import { ProviderType, Role } from '../common/enums';
import { ApiPaginatedResponse, ApiStandardErrors } from '../common/swagger/decorators';
import { ApiImageUpload, ImageUploadInterceptor } from '../uploads/image-upload';
import { HotelStatusViewDto, RoomStatusQueryDto } from './dto/availability.dto';
import {
  CreateHotelDto,
  HotelDto,
  HotelListItemDto,
  HotelListQueryDto,
  SetHotelPoliciesDto,
  UpdateHotelDto,
} from './dto/hotel.dto';
import { HotelIdParamDto, HotelImageParamsDto } from './dto/params.dto';
import { HotelReviewsDto, ReviewDto, ReviewListQueryDto } from './dto/review.dto';
import { RoomDto } from './dto/room.dto';
import {
  AvailableRoomDto,
  AvailableRoomsPageDto,
  AvailableRoomsQueryDto,
  HotelDetailsQueryDto,
  HotelSearchQueryDto,
  HotelSearchResultDto,
} from './dto/search.dto';
import { HotelSearchService } from './hotel-search.service';
import { HotelsService } from './hotels.service';
import { ReviewsService } from './reviews.service';
import { RoomAvailabilityService } from './room-availability.service';

/** HTL-02: how many of the newest reviews the hotel page shows. */
const HOTEL_PAGE_REVIEWS = 5;

class HotelDetailsDto extends HotelDto {
  @ApiProperty({
    type: [RoomDto],
    description: 'Active rooms. Admins and the hotel moderator also see deactivated rooms.',
  })
  rooms: RoomDto[];

  @ApiProperty({
    type: [AvailableRoomDto],
    required: false,
    description: 'Only when checkIn and checkOut are given: the rooms free for those dates, with the total stay price.',
  })
  availableRooms?: AvailableRoomDto[];

  @ApiProperty({
    type: [ReviewDto],
    description: `The ${HOTEL_PAGE_REVIEWS} newest reviews. All of them: GET /api/hotels/:id/reviews.`,
  })
  reviews: ReviewDto[];
}

@ApiTags('Hotels')
@Controller('hotels')
export class HotelsController {
  constructor(
    private readonly hotels: HotelsService,
    private readonly availability: RoomAvailabilityService,
    private readonly search: HotelSearchService,
    private readonly reviews: ReviewsService,
  ) {}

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
  create(@Body() dto: CreateHotelDto, @CurrentUser() user: AuthUser) {
    return this.hotels.create(dto, user);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: 'HTL-01: List hotels (no dates)',
    description: [
      'Every hotel, without dates, for the admin screens (pick a hotel for a new moderator, deactivate one) and for browsing. To find rooms for dates, use GET /api/hotels/search.',
      'Admins see deactivated hotels too and can filter them with isActive. Everyone else sees active hotels only (ACC-15).',
      'Filters: search (part of the name, case-insensitive), cityId, countryCode. sort: name (default), starClass, ratingAvg or createdAt, with "-" for descending. Paginated (page, limit).',
    ].join('\n\n'),
  })
  @ApiPaginatedResponse(HotelListItemDto)
  @ApiStandardErrors(400)
  list(@Query() query: HotelListQueryDto, @CurrentUser() user?: AuthUser) {
    return this.hotels.list(query, user);
  }

  // Declared before GET :id so "search" is never read as a hotel id.
  @Get('search')
  @Public()
  @ApiOperation({
    summary: 'HTL-11, HTL-12: Search hotels',
    description: [
      'By cityId or countryCode (not both), checkIn, checkOut, guests and rooms (default 1). Lists active hotels that have at least `rooms` rooms free for the whole stay whose largest `rooms` rooms together fit the guests (A-26).',
      "Check-out must be after check-in, and check-in can't be before today in the hotel city (400 CHECK_IN_IN_PAST).",
      'pricePerNight is the price of the cheapest qualifying room (A-504); minPrice/maxPrice are inclusive on it. minRating (1-5) excludes unrated hotels.',
      'sort: price (default), -price, rating or -rating (unrated hotels last). Paginated (page, limit).',
    ].join('\n\n'),
  })
  @ApiPaginatedResponse(HotelSearchResultDto)
  @ApiStandardErrors(400)
  searchHotels(@Query() query: HotelSearchQueryDto) {
    return this.search.search(query);
  }

  @Get(':id')
  @Public()
  @ApiOperation({
    summary: 'HTL-02: Hotel details',
    description:
      'Profile, photos, amenities, check-in/out times, cancellation tiers, average rating and number of ratings, the newest reviews, and rooms. With checkIn and checkOut it also lists the rooms free for those dates (availableRooms). A deactivated hotel is 404 except for admins and its moderator.',
  })
  @ApiOkResponse({ type: HotelDetailsDto })
  @ApiStandardErrors(400, 404)
  async findOne(
    @Param() { id }: HotelIdParamDto,
    @Query() query: HotelDetailsQueryDto,
    @CurrentUser() user?: AuthUser,
  ) {
    const details = await this.hotels.findDetails(id, user);
    const latest = await this.reviews.listForHotel(id, { page: 1, limit: HOTEL_PAGE_REVIEWS }, user);
    const page = { ...details, reviews: latest.items };
    if (query.checkIn === undefined || query.checkOut === undefined) return page;
    const available = await this.search.availableRooms(id, query.checkIn, query.checkOut, user);
    return { ...page, availableRooms: available.rooms };
  }

  @Get(':id/rooms/available')
  @Public()
  @ApiOperation({
    summary: 'HTL-15: Rooms free for my dates',
    description: [
      'The rooms free for the whole stay, with type, beds, max occupancy, price per night and the total stay price. Pick one or more roomIds for POST /api/hotel-bookings.',
      'Paginated (GEN-05): the stay fields come first, then items, page, limit, total and totalPages. sort: pricePerNight (default, cheapest first) or -pricePerNight.',
    ].join('\n\n'),
  })
  @ApiOkResponse({ type: AvailableRoomsPageDto })
  @ApiStandardErrors(400, 404)
  availableRooms(
    @Param() { id }: HotelIdParamDto,
    @Query() query: AvailableRoomsQueryDto,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.search.availableRoomsPage(id, query, user);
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

  @Get(':id/availability')
  @Roles(Role.HOTEL_MODERATOR)
  @AssignedProvider(ProviderType.HOTEL)
  @ApiCookieAuth(COOKIE_AUTH)
  @ApiOperation({
    summary: 'HTL-08: Room status for a date range (assigned moderator)',
    description:
      'For each room and each night in [from, to) (at most 62 nights): AVAILABLE; BOOKED with the reservation reference (a Pending Payment hold has no reference yet, so it shows its bookingId and bookingStatus); or BLOCKED with reason BLOCKED_RANGE (a moderator block) or NOT_OPEN (outside every availability range) (A-48). Deactivated rooms are included with isActive false.',
  })
  @ApiOkResponse({ type: HotelStatusViewDto })
  @ApiStandardErrors(400, 401, 403, 404)
  statusView(@Param() { id }: HotelIdParamDto, @Query() query: RoomStatusQueryDto) {
    return this.availability.statusView(id, query);
  }

  @Get(':id/reviews')
  @Public()
  @ApiOperation({
    summary: "HTL-24: A hotel's rating and reviews",
    description:
      'Average rating, number of ratings and the reviews, newest first, paginated (page, limit). Reviews hidden by an admin are left out of the list and the average (A-49), except that their author and admins still see them.',
  })
  @ApiOkResponse({ type: HotelReviewsDto })
  @ApiStandardErrors(400, 404)
  listReviews(@Param() { id }: HotelIdParamDto, @Query() query: ReviewListQueryDto, @CurrentUser() user?: AuthUser) {
    return this.reviews.listForHotel(id, query, user);
  }
}
