// Owner: Member 8. BLG-01, BLG-02, BLG-03, BLG-04, BLG-06, BLG-08, BLG-09, BLG-10, BLG-12, GEN-08,
// GEN-10, ACC-12, A-32.
// Tags are embedded as normalized strings: a tag has no attributes of its own, so a Tag collection
// would only add a join. Comments and likes are separate collections (unbounded, see their schemas);
// the post keeps their counts so lists and search don't have to count.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { LIMITS, MAX_IMAGES_PER_ENTITY } from '../../common/constants';
import { PostStatus } from '../../common/enums';
import { ImageRef, ImageRefSchema } from '../../common/schemas';

/** BLG-08: trimmed, lowercase, de-duplicated. "Cairo " and "cairo" are the same tag. */
export function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter((t) => t.length > 0))];
}

@Schema({ collection: 'posts', timestamps: true })
export class Post {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 200 })
  title: string;

  @Prop({ type: String, required: true, trim: true, minlength: 1, maxlength: 20000 })
  body: string;

  /** BLG-08: at most 5 tags, each at most 30 characters. */
  @Prop({
    type: [{ type: String, maxlength: LIMITS.tagLengthMax }],
    default: [],
    set: normalizeTags,
    validate: { validator: (v: string[]) => v.length <= LIMITS.postTagsMax, message: 'At most 5 tags (BLG-08).' },
  })
  tags: string[];

  /** GEN-08: at most 5. */
  @Prop({
    type: [ImageRefSchema],
    default: [],
    validate: {
      validator: (v: ImageRef[]) => v.length <= MAX_IMAGES_PER_ENTITY,
      message: 'A post has at most 5 images (GEN-08).',
    },
  })
  images: ImageRef[];

  /** BLG-01: only PUBLISHED posts are public; drafts are visible only to their author. */
  @Prop({ type: String, required: true, enum: Object.values(PostStatus), default: PostStatus.DRAFT })
  status: PostStatus;

  /** Set the first time the post is published; the date shown on the post. */
  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  /** BLG-06: kept in step with the likes collection ($inc in the same operation). */
  @Prop({ type: Number, required: true, default: 0, min: 0 })
  likeCount: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  commentCount: number;

  /** BLG-09: likeCount + commentCount, stored so search can sort on an index. */
  @Prop({ type: Number, required: true, default: 0, min: 0 })
  interactionScore: number;

  /** GEN-10, A-32: hidden posts are visible only to their author and admins. */
  @Prop({ type: Boolean, required: true, default: false })
  isHidden: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export type PostDocument = HydratedDocument<Post>;
export const PostSchema = SchemaFactory.createForClass(Post);

// BLG-02: public list, newest first.
PostSchema.index({ status: 1, isHidden: 1, publishedAt: -1 });
// BLG-09: search results ordered by interaction score, then newest.
PostSchema.index({ status: 1, isHidden: 1, interactionScore: -1, publishedAt: -1 });
// BLG-08: posts with a tag.
PostSchema.index({ tags: 1, status: 1, publishedAt: -1 });
// BLG-03, BLG-12: an author's posts.
PostSchema.index({ authorId: 1, status: 1, createdAt: -1 });
// BLG-09: keyword in title or tags (author names are matched through the users collection).
PostSchema.index({ title: 'text', tags: 'text' }, { weights: { title: 3, tags: 2 } });
