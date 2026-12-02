// Owner: Member 5. HTL-23 one review per Completed reservation (create, edit, delete), HTL-24 a hotel's reviews and
// rating, A-49 hidden reviews left out of the rating, ACC-12 "Deleted user" for deactivated authors.
//
// Hotel.ratingAvg and ratingCount are recalculated from the visible reviews in the SAME transaction as every write.
// That write also increments the hotel's version, so two transactions that change reviews of the same hotel at once
// always conflict on the hotel document: MongoDB retries the later one, which then sees the first one's review.
// The average can therefore never be computed from a stale set of reviews.
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { User } from '../accounts/schemas/user.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { AccountStatus, BookingStatus, Role } from '../common/enums';
import { roundMoney } from '../common/money';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schema';
import { CreateReviewDto, ReviewListQueryDto, UpdateReviewDto } from './dto/review.dto';
import { hotelNotFound, isDuplicateKey } from './hotel-errors';
import { canManageHotel } from './hotel-views';
import { Hotel } from './schemas/hotel.schema';
import { Review } from './schemas/review.schema';

type PlainReview = Review & { _id: Types.ObjectId };

export const DELETED_USER_NAME = 'Deleted user';

export function reviewNotFound(): NotFoundException {
  return new NotFoundException({ code: 'REVIEW_NOT_FOUND', message: 'Review not found' });
}

@Injectable()
export class ReviewsService {
  constructor(
    @InjectModel(Review.name) private readonly reviews: Model<Review>,
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    @InjectModel(HotelBooking.name) private readonly bookings: Model<HotelBooking>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  /**
   * HTL-23: the owner of a Completed reservation rates it once (1-5) with an optional text (<= 1000 characters),
   * however many rooms it had. Another user's reservation is a 404, so it stays invisible (ACC-11).
   */
  async create(bookingId: string, user: AuthUser, dto: CreateReviewDto) {
    const booking = await this.bookings
      .findOne({ _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(user.id) })
      .lean();
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    if (booking.status !== BookingStatus.COMPLETED) {
      throw new ConflictException({
        code: 'BOOKING_NOT_COMPLETED',
        message: `Only a Completed stay can be reviewed (this booking is ${booking.status}). A Confirmed stay becomes Completed after its check-out date.`,
      });
    }
    try {
      const review = await this.inTransaction(async (session) => {
        const [created] = await this.reviews.create(
          [
            {
              bookingId: booking._id,
              hotelId: booking.hotelId,
              userId: booking.userId,
              rating: dto.rating,
              text: dto.text ?? '',
            },
          ],
          { session },
        );
        await this.recomputeRating(booking.hotelId, session);
        return created.toObject();
      });
      return this.toView(review, await this.authorNames([review]));
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw new ConflictException({
          code: 'REVIEW_ALREADY_EXISTS',
          message: 'This booking already has a review. Edit it with PATCH /api/reviews/:id.',
        });
      }
      throw error;
    }
  }

  /**
   * HTL-23: the traveller's review of their reservation, or null before they write one, so the reservation page
   * can show the form or the review with Edit and Delete. Another user's reservation is a 404 (ACC-11).
   */
  async findForBooking(bookingId: string, user: AuthUser) {
    const booking = await this.bookings
      .findOne({ _id: new Types.ObjectId(bookingId), userId: new Types.ObjectId(user.id) }, { _id: 1 })
      .lean();
    if (!booking) throw new NotFoundException({ code: 'BOOKING_NOT_FOUND', message: 'Booking not found' });
    const review = await this.reviews.findOne({ bookingId: booking._id }).lean<PlainReview>();
    return { review: review ? this.toView(review, await this.authorNames([review])) : null };
  }

  /** HTL-23: the author edits the rating and/or text; the hotel's rating is recalculated. */
  async update(reviewId: string, user: AuthUser, dto: UpdateReviewDto) {
    const changes: Partial<Review> = {};
    if (dto.rating !== undefined) changes.rating = dto.rating;
    if (dto.text !== undefined) changes.text = dto.text;
    if (Object.keys(changes).length === 0) {
      throw new BadRequestException({ code: 'NOTHING_TO_UPDATE', message: 'Send rating and/or text' });
    }
    const review = await this.inTransaction(async (session) => {
      const updated = await this.reviews.findOneAndUpdate(
        { _id: new Types.ObjectId(reviewId), userId: new Types.ObjectId(user.id) },
        { $set: changes },
        { returnDocument: 'after', runValidators: true, session, lean: true },
      );
      if (!updated) throw reviewNotFound();
      await this.recomputeRating(updated.hotelId, session);
      return updated as PlainReview;
    });
    return this.toView(review, await this.authorNames([review]));
  }

  /** HTL-23: the author deletes their review; the hotel's rating is recalculated. */
  async remove(reviewId: string, user: AuthUser): Promise<void> {
    await this.inTransaction(async (session) => {
      const deleted = await this.reviews.findOneAndDelete(
        { _id: new Types.ObjectId(reviewId), userId: new Types.ObjectId(user.id) },
        { session },
      );
      if (!deleted) throw reviewNotFound();
      await this.recomputeRating(deleted.hotelId, session);
    });
  }

  /**
   * HTL-24: the hotel's average rating, number of ratings and reviews, newest first, paginated.
   * GEN-10: hidden reviews are shown only to their author and to admins.
   */
  async listForHotel(hotelId: string, query: ReviewListQueryDto, viewer?: AuthUser) {
    const hotel = await this.hotels.findById(hotelId).lean();
    if (!hotel || (!hotel.isActive && !canManageHotel(viewer, hotelId))) throw hotelNotFound();
    const filter: Record<string, unknown> = { hotelId: hotel._id };
    if (viewer?.role !== Role.ADMIN) {
      filter.$or = viewer ? [{ isHidden: false }, { userId: new Types.ObjectId(viewer.id) }] : [{ isHidden: false }];
    }
    const page = query.page ?? 1;
    const limit = query.limit;
    const [items, total] = await Promise.all([
      this.reviews
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<PlainReview[]>(),
      this.reviews.countDocuments(filter),
    ]);
    const names = await this.authorNames(items);
    return {
      ratingAvg: hotel.ratingAvg ?? null,
      ratingCount: hotel.ratingCount,
      items: items.map((r) => this.toView(r, names)),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * HTL-23, HTL-24, A-49: average and count of the hotel's visible reviews, rounded to 2 decimals; null while there are
   * none. Must run inside the transaction that changed a review (see the note at the top of this file).
   */
  async recomputeRating(hotelId: Types.ObjectId, session: ClientSession): Promise<void> {
    const [stats] = await this.reviews
      .aggregate<{ avg: number; count: number }>([
        { $match: { hotelId: new Types.ObjectId(String(hotelId)), isHidden: false } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
      ])
      .session(session);
    await this.hotels.updateOne(
      { _id: hotelId },
      { $set: { ratingAvg: stats ? roundMoney(stats.avg) : null, ratingCount: stats?.count ?? 0 }, $inc: { __v: 1 } },
      { session },
    );
  }

  async inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    const session = await this.reviews.db.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  private async authorNames(reviews: PlainReview[]): Promise<Map<string, string>> {
    const ids = [...new Set(reviews.map((r) => String(r.userId)))].map((id) => new Types.ObjectId(id));
    const users = await this.users.find({ _id: { $in: ids } }, { name: 1, status: 1 }).lean();
    return new Map(
      users.map((u) => [String(u._id), u.status === AccountStatus.DEACTIVATED ? DELETED_USER_NAME : u.name]),
    );
  }

  private toView(review: PlainReview, names: Map<string, string>) {
    return {
      _id: String(review._id),
      hotelId: String(review.hotelId),
      bookingId: String(review.bookingId),
      userId: String(review.userId),
      rating: review.rating,
      text: review.text,
      authorName: names.get(String(review.userId)) ?? DELETED_USER_NAME,
      isHidden: review.isHidden,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
    };
  }
}
