// Owner: Member 8. BLG-06.
// One document per (post, user). The unique index makes a second like by the same user fail even
// under concurrent requests; the post's likeCount is changed in the same flow only when the insert
// or delete actually happened.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

@Schema({ collection: 'likes', timestamps: { createdAt: true, updatedAt: false } })
export class Like {
  @Prop({ type: Types.ObjectId, ref: 'Post', required: true })
  postId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  createdAt: Date;
}

export type LikeDocument = HydratedDocument<Like>;
export const LikeSchema = SchemaFactory.createForClass(Like);

// Uniqueness (BLG-06): at most one like per user per post.
LikeSchema.index({ postId: 1, userId: 1 }, { unique: true });
