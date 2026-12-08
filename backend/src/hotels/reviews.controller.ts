// Owner: Member 5. HTL-23: review a Completed stay, read, edit or delete my review.
// (The list of a hotel's reviews, HTL-24, is GET /api/hotels/:id/reviews in hotels.controller.ts.)
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsMongoId } from 'class-validator';
import { CurrentUser, Roles } from '../accounts/decorators/access.decorators';
import { COOKIE_AUTH } from '../app.setup';
import type { AuthUser } from '../common/auth/auth-user';
import { Role } from '../common/enums';
import { ApiStandardErrors } from '../common/swagger/decorators';
import { CreateReviewDto, MyReviewDto, ReviewDto, UpdateReviewDto } from './dto/review.dto';
import { ReviewsService } from './reviews.service';

class BookingIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60730', description: 'Hotel booking id' })
  @IsMongoId()
  id: string;
}

class ReviewIdParamDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60750', description: 'Review id' })
  @IsMongoId()
  id: string;
}

@ApiTags('Hotel reviews')
@ApiCookieAuth(COOKIE_AUTH)
@Roles(Role.USER)
@Controller('hotel-bookings')
export class BookingReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get(':id/review')
  @ApiOperation({
    summary: 'HTL-23: My review of this reservation',
    description:
      "The review I wrote for this reservation, or { review: null } before I write one (the reservation page then shows the form). Another user's booking is 404.",
  })
  @ApiOkResponse({ type: MyReviewDto })
  @ApiStandardErrors(400, 401, 403, 404)
  mine(@Param() { id }: BookingIdParamDto, @CurrentUser() user: AuthUser) {
    return this.reviews.findForBooking(id, user);
  }

  @Post(':id/review')
  @ApiOperation({
    summary: 'HTL-23: Review my completed stay',
    description:
      "One rating (whole number 1-5) and an optional text (at most 1000 characters) per Completed reservation, however many rooms it had. 409 BOOKING_NOT_COMPLETED before the stay is Completed; 409 REVIEW_ALREADY_EXISTS for a second review. Another user's booking is 404.",
  })
  @ApiCreatedResponse({ type: ReviewDto })
  @ApiStandardErrors(400, 401, 403, 404, 409)
  create(@Param() { id }: BookingIdParamDto, @Body() dto: CreateReviewDto, @CurrentUser() user: AuthUser) {
    return this.reviews.create(id, user, dto);
  }
}

@ApiTags('Hotel reviews')
@ApiCookieAuth(COOKIE_AUTH)
@Roles(Role.USER)
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Patch(':id')
  @ApiOperation({
    summary: 'HTL-23: Edit my review',
    description: 'Rating and/or text. The hotel average is recalculated. Only the author; anyone else gets 404.',
  })
  @ApiOkResponse({ type: ReviewDto })
  @ApiStandardErrors(400, 401, 403, 404)
  update(@Param() { id }: ReviewIdParamDto, @Body() dto: UpdateReviewDto, @CurrentUser() user: AuthUser) {
    return this.reviews.update(id, user, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'HTL-23: Delete my review',
    description:
      'The hotel average is recalculated. Only the author; anyone else gets 404. Admins use the moderation endpoints.',
  })
  @ApiNoContentResponse({ description: 'Deleted.' })
  @ApiStandardErrors(400, 401, 403, 404)
  async remove(@Param() { id }: ReviewIdParamDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.reviews.remove(id, user);
  }
}
