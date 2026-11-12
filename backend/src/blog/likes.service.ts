// Owner: Member 8. BLG-06: like a post once, remove the like, and keep the like count right.
//
// Concurrency: the unique index { postId, userId } on likes makes a second like by the same user fail, even when
// requests arrive at the same moment. The like and the post's $inc run in one transaction, so likeCount changes
// only when a like was really inserted or deleted.
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth/auth-user';
import { LikeStatusDto } from './dto/comment.dto';
import { postNotFound, PostsService } from './posts.service';
import { Like } from './schemas/like.schema';
import { Post } from './schemas/post.schema';

const DUPLICATE_KEY = 11000;

@Injectable()
export class LikesService {
  constructor(
    @InjectModel(Like.name) private readonly likeModel: Model<Like>,
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    private readonly posts: PostsService,
  ) {}

  async like(postId: string, user: AuthUser): Promise<LikeStatusDto> {
    const post = await this.posts.findPostForInteraction(postId, user);
    try {
      await this.inTransaction(async (session) => {
        await this.likeModel.create([{ postId: post._id, userId: new Types.ObjectId(user.id) }], { session });
        await this.postModel.updateOne({ _id: post._id }, { $inc: { likeCount: 1, interactionScore: 1 } }, { session });
      });
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new ConflictException({ code: 'ALREADY_LIKED', message: 'You already like this post' });
      }
      throw error;
    }
    return this.status(post._id, true);
  }

  async unlike(postId: string, user: AuthUser): Promise<LikeStatusDto> {
    const post = await this.postModel.findById(postId, { authorId: 1, status: 1, isHidden: 1 }).lean().exec();
    if (!post || !(await this.posts.canView(post, user))) throw postNotFound();
    const removed = await this.inTransaction(async (session) => {
      const result = await this.likeModel.deleteOne(
        { postId: post._id, userId: new Types.ObjectId(user.id) },
        { session },
      );
      if (result.deletedCount !== 1) return false;
      await this.postModel.updateOne(
        { _id: post._id, likeCount: { $gt: 0 } },
        { $inc: { likeCount: -1, interactionScore: -1 } },
        { session },
      );
      return true;
    });
    if (!removed) throw new NotFoundException({ code: 'LIKE_NOT_FOUND', message: 'You have not liked this post' });
    return this.status(post._id, false);
  }

  private async status(postId: Types.ObjectId, liked: boolean): Promise<LikeStatusDto> {
    const post = await this.postModel.findById(postId, { likeCount: 1 }).lean().exec();
    return { postId: postId.toString(), liked, likeCount: post?.likeCount ?? 0 };
  }

  private async inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
    const session = await this.likeModel.db.startSession();
    try {
      return await session.withTransaction(() => work(session));
    } finally {
      await session.endSession();
    }
  }
}
