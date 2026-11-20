// Owner: Member 5. HTL-23, HTL-24, GEN-09, GEN-10, ACC-12, A-32.
// Its own collection: reviews are listed per hotel with pagination, edited and deleted by their
// author, and reported or hidden on their own. Hotel.ratingAvg/ratingCount are kept in sync.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { LIMITS } from '../../common/constants';

@Schema({ collection: 'reviews', timestamps: true })
export class Review {
  /** HTL-23: one review per Completed reservation (unique). */
  @Prop({ type: Types.ObjectId, ref: 'HotelBooking', required: true })
  bookingId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Hotel', required: true })
  hotelId: Types.ObjectId;

  /** The reservation's owner. Shown as "Deleted user" if the account is deactivated (ACC-12). */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  /** Integer 1-5. */
  @Prop({ type: Number, required: true, min: 1, max: 5, validate: Number.isInteger })
  rating: number;

  /** Optional, max 1000 characters. */
  @Prop({ type: String, trim: true, maxlength: LIMITS.reviewTextMax, default: '' })
  text: string;

  /** GEN-10, A-32: hidden reviews are visible only to their author and admins. */
  @Prop({ type: Boolean, required: true, default: false })
  isHidden: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type ReviewDocument = HydratedDocument<Review>;
export const ReviewSchema = SchemaFactory.createForClass(Review);

// Uniqueness (HTL-23): one review per reservation.
ReviewSchema.index({ bookingId: 1 }, { unique: true });
// HTL-24: a hotel's visible reviews, newest first.
ReviewSchema.index({ hotelId: 1, isHidden: 1, createdAt: -1 });
ReviewSchema.index({ userId: 1 });
