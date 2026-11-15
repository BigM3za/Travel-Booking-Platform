// Owner: Member 8. The blog's ModeratableContentService implementations for POST and COMMENT
// (docs/contracts/content-moderation.md §3), registered with the moderation module at startup.
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import type { AuthUser } from '../common/auth/auth-user';
import { ContentType, ReportStatus, Role } from '../common/enums';
import { ModeratableContentService, ModerationRegistry } from '../moderation/moderatable-content';
import { commentNotFound, CommentsService } from './comments.service';
import { postNotFound, PostsService } from './posts.service';
import { Comment } from './schemas/comment.schema';
import { Post } from './schemas/post.schema';

/** The reporter as the visibility rules see them: a registered traveller (GEN-09). */
function asTraveller(userId: string): AuthUser {
  return { id: userId, email: '', role: Role.USER };
}

@Injectable()
export class PostModeration implements ModeratableContentService, OnModuleInit {
  readonly contentType = ContentType.POST;

  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    private readonly posts: PostsService,
    private readonly registry: ModerationRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async isReportable(id: string, userId: string): Promise<boolean> {
    const post = isValidObjectId(id) ? await this.postModel.findById(id).lean().exec() : null;
    return !!post && (await this.posts.canView(post, asTraveller(userId)));
  }

  async getAuthorId(id: string): Promise<string | null> {
    const post = await this.postModel.findById(id, { authorId: 1 }).lean().exec();
    return post ? post.authorId.toString() : null;
  }

  /** Conditional update: true only for the request that actually changed the flag. */
  async setHidden(id: string, hidden: boolean): Promise<boolean> {
    const result = await this.postModel
      .updateOne({ _id: id, isHidden: !hidden }, { $set: { isHidden: hidden } })
      .exec();
    if (result.modifiedCount === 1) return true;
    if (!(await this.postModel.exists({ _id: id }))) throw postNotFound();
    return false;
  }

  /** Cleanup: its comments, likes, image files and the open reports about them (contract §3). */
  async deleteByAdmin(id: string): Promise<void> {
    const post = await this.postModel.findById(id).exec();
    if (!post) throw postNotFound();
    // The reports about the post itself are closed by ReportsService with the admin's details.
    await this.posts.deleteWithCleanup(post, ReportStatus.CONTENT_DELETED);
  }

  async preview(id: string): Promise<string | null> {
    const post = await this.postModel.findById(id, { title: 1 }).lean().exec();
    return post?.title ?? null;
  }
}

@Injectable()
export class CommentModeration implements ModeratableContentService, OnModuleInit {
  readonly contentType = ContentType.COMMENT;

  constructor(
    @InjectModel(Comment.name) private readonly commentModel: Model<Comment>,
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    private readonly posts: PostsService,
    private readonly comments: CommentsService,
    private readonly registry: ModerationRegistry,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  /** A comment is reportable if it is visible (not hidden) on a post the user can see. */
  async isReportable(id: string, userId: string): Promise<boolean> {
    const comment = isValidObjectId(id) ? await this.commentModel.findById(id).lean().exec() : null;
    if (!comment || comment.isHidden) return false;
    const post = await this.postModel.findById(comment.postId, { authorId: 1, status: 1, isHidden: 1 }).lean().exec();
    return !!post && (await this.posts.canView(post, asTraveller(userId)));
  }

  async getAuthorId(id: string): Promise<string | null> {
    const comment = await this.commentModel.findById(id, { authorId: 1 }).lean().exec();
    return comment ? comment.authorId.toString() : null;
  }

  /** Keeps the post's commentCount and interactionScore in step (A-803). */
  async setHidden(id: string, hidden: boolean): Promise<boolean> {
    return this.comments.setHidden(id, hidden);
  }

  /** Cleanup: lower the post's counters if the comment was counted (contract §3). */
  async deleteByAdmin(id: string): Promise<void> {
    const comment = await this.commentModel.findById(id).lean().exec();
    if (!comment) throw commentNotFound();
    await this.comments.deleteWithCounters(comment);
  }

  async preview(id: string): Promise<string | null> {
    const comment = await this.commentModel.findById(id, { body: 1 }).lean().exec();
    return comment ? comment.body.slice(0, 100) : null;
  }
}
