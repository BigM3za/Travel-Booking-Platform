// Owner: Member 8. Comments: BLG-05 (add), BLG-07 (edit and delete your own).
// A post's commentCount and interactionScore count its visible comments; they change in the same transaction
// as the comment itself, so the numbers can't drift (BLG-09 ordering depends on them).
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth/auth-user';
import { ContentType, ReportStatus } from '../common/enums';
import { ReportsService } from '../moderation/reports.service';
import { CommentDto } from './dto/comment.dto';
import { authorOf, PostsService } from './posts.service';
import { Comment, CommentDocument } from './schemas/comment.schema';
import { Post } from './schemas/post.schema';

@Injectable()
export class CommentsService {
  constructor(
    @InjectModel(Comment.name) private readonly commentModel: Model<Comment>,
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    private readonly posts: PostsService,
    private readonly reports: ReportsService,
  ) {}

  /** BLG-05: only on a published, visible post. */
  async create(postId: string, user: AuthUser, body: string): Promise<CommentDto> {
    const post = await this.posts.findPostForInteraction(postId, user);
    const comment = await this.inTransaction(async (session) => {
      const [created] = await this.commentModel.create(
        [{ postId: post._id, authorId: new Types.ObjectId(user.id), body }],
        { session },
      );
      await this.changePostCounters(post._id, 1, session);
      return created;
    });
    return this.toDto(comment);
  }

  /** BLG-07: only the comment's author. */
  async update(id: string, user: AuthUser, body: string): Promise<CommentDto> {
    const comment = await this.findOwnComment(id, user);
    comment.body = body;
    await comment.save();
    return this.toDto(comment);
  }

  /** BLG-07: only the comment's author. Admins delete through moderation (GEN-10). */
  async remove(id: string, user: AuthUser): Promise<void> {
    const comment = await this.findOwnComment(id, user);
    await this.deleteWithCounters(comment);
    // A-806: reports about a comment that no longer exists are closed.
    await this.reports.closeOpenReports(ContentType.COMMENT, [comment._id], ReportStatus.CONTENT_DELETED);
  }

  /**
   * GEN-10: hide or unhide a comment. Only an actual change touches the counters, so hiding twice can't
   * lower commentCount twice (A-803). Returns true only if this call changed the flag.
   */
  async setHidden(id: string, hidden: boolean): Promise<boolean> {
    return this.inTransaction(async (session) => {
      const changed = await this.commentModel
        .findOneAndUpdate({ _id: id, isHidden: !hidden }, { $set: { isHidden: hidden } }, { session })
        .exec();
      if (changed) {
        await this.changePostCounters(changed.postId, hidden ? -1 : 1, session);
        return true;
      }
      if (!(await this.commentModel.exists({ _id: id }).session(session))) throw commentNotFound();
      return false;
    });
  }

  /** Deletes a comment and, if it was counted (not hidden), lowers the post's counters. Used by moderation too. */
  async deleteWithCounters(comment: Pick<Comment, 'postId' | 'isHidden'> & { _id: Types.ObjectId }): Promise<void> {
    await this.inTransaction(async (session) => {
      const deleted = await this.commentModel.deleteOne({ _id: comment._id }, { session });
      if (deleted.deletedCount === 1 && !comment.isHidden) {
        await this.changePostCounters(comment.postId, -1, session);
      }
    });
  }

  /** Changes commentCount and interactionScore together; never below zero. */
  async changePostCounters(postId: Types.ObjectId, delta: 1 | -1, session?: ClientSession): Promise<void> {
    const filter = delta < 0 ? { _id: postId, commentCount: { $gt: 0 } } : { _id: postId };
    await this.postModel.updateOne(filter, { $inc: { commentCount: delta, interactionScore: delta } }, { session });
  }

  /**
   * A comment you can't see is 404; someone else's comment you can see is 403 (BLG-07).
   * You can always reach your own comment, even if an admin hid it.
   */
  private async findOwnComment(id: string, user: AuthUser): Promise<CommentDocument> {
    const comment = await this.commentModel.findById(id).exec();
    if (!comment) throw commentNotFound();
    if (comment.authorId.toString() === user.id) return comment;
    const post = await this.postModel.findById(comment.postId, { authorId: 1, status: 1, isHidden: 1 }).lean().exec();
    if (!comment.isHidden && post && (await this.posts.canView(post, user))) {
      throw new ForbiddenException({
        code: 'NOT_COMMENT_AUTHOR',
        message: 'You can only edit or delete your own comments',
      });
    }
    throw commentNotFound();
  }

  private async toDto(comment: CommentDocument): Promise<CommentDto> {
    const authors = await this.posts.authorsById([comment.authorId]);
    return {
      _id: comment._id.toString(),
      postId: comment.postId.toString(),
      author: authorOf(comment.authorId, authors),
      body: comment.body,
      isHidden: comment.isHidden,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }

  private async inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    const session = await this.commentModel.db.startSession();
    try {
      return await session.withTransaction(() => work(session));
    } finally {
      await session.endSession();
    }
  }
}

export function commentNotFound(): NotFoundException {
  return new NotFoundException({ code: 'COMMENT_NOT_FOUND', message: 'Comment not found' });
}
