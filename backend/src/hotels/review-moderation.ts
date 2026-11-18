// Owner: Member 5. GEN-09, GEN-10, A-32, A-49: the REVIEW handler of docs/contracts/content-moderation.md §3.
//
// Registration: ModerationModule imports AccountsModule, which imports HotelsModule. If HotelsModule imported
// ModerationModule back, the modules would form a cycle. So instead of importing it, this handler looks the
// registry up once at startup with ModuleRef (strict: false finds a provider in any module). Every provider
// exists before onModuleInit runs, so the registry is always there.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import { ContentType } from '../common/enums';
import { ModeratableContentService, ModerationRegistry } from '../moderation/moderatable-content';
import { reviewNotFound, ReviewsService } from './reviews.service';
import { Review } from './schemas/review.schema';

@Injectable()
export class ReviewModeration implements ModeratableContentService, OnModuleInit {
  readonly contentType = ContentType.REVIEW;

  constructor(
    @InjectModel(Review.name) private readonly reviewModel: Model<Review>,
    private readonly reviews: ReviewsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit(): void {
    this.moduleRef.get(ModerationRegistry, { strict: false }).register(this);
  }

  /** A review can be reported when it exists and is visible: not hidden (GEN-10), or the reporter's own. */
  async isReportable(id: string, userId: string): Promise<boolean> {
    if (!isValidObjectId(id)) return false;
    const review = await this.reviewModel.findById(id, { isHidden: 1, userId: 1 }).lean();
    return !!review && (!review.isHidden || String(review.userId) === userId);
  }

  async getAuthorId(id: string): Promise<string | null> {
    if (!isValidObjectId(id)) return null;
    const review = await this.reviewModel.findById(id, { userId: 1 }).lean();
    return review ? String(review.userId) : null;
  }

  /**
   * Conditional update: true only for the request that actually changed the flag. A-49: the hotel's rating is
   * recalculated in the same transaction, because hidden reviews don't count.
   */
  async setHidden(id: string, hidden: boolean): Promise<boolean> {
    return this.reviews.inTransaction(async (session) => {
      const review = await this.reviewModel.findOneAndUpdate(
        { _id: new Types.ObjectId(id), isHidden: !hidden },
        { $set: { isHidden: hidden } },
        { returnDocument: 'after', session, lean: true },
      );
      if (review) {
        await this.reviews.recomputeRating(review.hotelId, session);
        return true;
      }
      if (!(await this.reviewModel.exists({ _id: id }).session(session))) throw reviewNotFound();
      return false;
    });
  }

  /** Contract §3 cleanup for REVIEW: recalculate the hotel's rating. Open reports are closed by Member 8. */
  async deleteByAdmin(id: string): Promise<void> {
    await this.reviews.inTransaction(async (session) => {
      const review = await this.reviewModel.findOneAndDelete({ _id: new Types.ObjectId(id) }, { session });
      if (!review) throw reviewNotFound();
      await this.reviews.recomputeRating(review.hotelId, session);
    });
  }

  /** Shown to admins in the report list: the rating and the start of the text. */
  async preview(id: string): Promise<string | null> {
    const review = await this.reviewModel.findById(id, { rating: 1, text: 1 }).lean();
    if (!review) return null;
    const text = review.text.length > 100 ? `${review.text.slice(0, 97)}...` : review.text;
    return text ? `${review.rating}/5: ${text}` : `${review.rating}/5`;
  }
}
