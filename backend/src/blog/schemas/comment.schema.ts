// Owner: Member 8. BLG-05, BLG-07, GEN-09, GEN-10, ACC-12, A-32.
// Its own collection: a post can have any number of comments, and each one is edited, deleted,
// reported and hidden on its own (an embedded array would grow without bound).
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { LIMITS } from '../../common/constants';

@Schema({ collection: 'comments', timestamps: true })
export class Comment {
  @Prop({ type: Types.ObjectId, ref: 'Post', required: true })
  postId: Types.ObjectId;

  /** Shown as "Deleted user" if the account is deactivated (ACC-12). */
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  /** Non-empty, max 500 characters (BLG-05). */
  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: LIMITS.commentMax })
  body: string;

  /** GEN-10, A-32. */
  @Prop({ type: Boolean, required: true, default: false })
  isHidden: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type CommentDocument = HydratedDocument<Comment>;
export const CommentSchema = SchemaFactory.createForClass(Comment);

// BLG-05: a post's comments in chronological order.
CommentSchema.index({ postId: 1, isHidden: 1, createdAt: 1 });
CommentSchema.index({ authorId: 1 });
