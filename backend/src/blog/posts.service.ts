/// <reference types="multer" />
// Owner: Member 8. Posts: BLG-01 create, BLG-02 list and view, BLG-03 my posts, BLG-04 edit and delete,
// BLG-08 tags. Visibility rules: GEN-10 (isHidden) and A-50 (deactivated authors).
import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, SortOrder, Types } from 'mongoose';
import { User } from '../accounts/schemas/user.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { MAX_IMAGES_PER_ENTITY } from '../common/constants';
import { ListQueryDto } from '../common/dto/list-query.dto';
import { Paginated } from '../common/dto/paginated.dto';
import { AccountStatus, ContentType, PostStatus, ReportStatus, Role } from '../common/enums';
import { paginate } from '../common/pagination';
import { ReportsService } from '../moderation/reports.service';
import { UploadsService } from '../uploads/uploads.service';
import {
  CreatePostDto,
  MyPostDto,
  MyPostsQueryDto,
  POST_EXCERPT_LENGTH,
  PostAuthorDto,
  PostDetailDto,
  PostsQueryDto,
  PostSummaryDto,
  UpdatePostDto,
} from './dto/post.dto';
import { Comment } from './schemas/comment.schema';
import { Like } from './schemas/like.schema';
import { normalizeTags, Post, PostDocument } from './schemas/post.schema';

/** A-50: how a deactivated (or missing) account is shown. */
export const DELETED_USER_NAME = 'Deleted user';

type LeanPost = Post & { _id: Types.ObjectId };

/** BLG-09: interaction score (likes + comments) descending, newest first on ties. */
const SEARCH_SORT: Record<string, SortOrder> = { interactionScore: -1, publishedAt: -1, _id: 1 };

/** A keyword is matched literally: "c++" or "(cairo)" must not be read as a regular expression. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
type LeanComment = Comment & { _id: Types.ObjectId };

@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    @InjectModel(Comment.name) private readonly commentModel: Model<Comment>,
    @InjectModel(Like.name) private readonly likeModel: Model<Like>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly uploads: UploadsService,
    private readonly reports: ReportsService,
  ) {}

  // ---------- BLG-01 ----------

  async create(user: AuthUser, dto: CreatePostDto): Promise<PostDocument> {
    const status = dto.status ?? PostStatus.DRAFT;
    const post = await this.postModel.create({
      authorId: new Types.ObjectId(user.id),
      title: dto.title,
      body: dto.body,
      tags: dto.tags ?? [],
      status,
      publishedAt: status === PostStatus.PUBLISHED ? new Date() : null,
    });
    return post;
  }

  // ---------- BLG-02 ----------

  /**
   * Public list (BLG-02) and keyword search (BLG-09): published, not hidden (GEN-10), author not deactivated
   * (A-50). Newest first by default; with a keyword, interaction score first and newest on ties.
   */
  async listPublic(query: PostsQueryDto): Promise<Paginated<PostSummaryDto>> {
    const conditions: QueryFilter<Post>[] = [await this.publicFilter()];
    if (query.tag) conditions.push({ tags: normalizeTags([query.tag])[0] });
    if (query.q) {
      const keyword = new RegExp(escapeRegex(query.q), 'i');
      const matchingAuthors = await this.userModel
        .find({ name: keyword, status: { $ne: AccountStatus.DEACTIVATED } }, { _id: 1 })
        .lean()
        .exec();
      conditions.push({
        $or: [{ title: keyword }, { tags: keyword }, { authorId: { $in: matchingAuthors.map((u) => u._id) } }],
      });
    }
    const sort = query.q && !query.sort ? SEARCH_SORT : undefined;
    return this.publishedPage({ $and: conditions }, query, sort);
  }

  /** BLG-08: the published posts with one tag (tags are clickable). */
  async listByTag(tag: string, query: ListQueryDto): Promise<Paginated<PostSummaryDto>> {
    const filter = { $and: [await this.publicFilter(), { tags: normalizeTags([tag])[0] }] };
    return this.publishedPage(filter, query);
  }

  /** BLG-12: one author's published posts, newest first. */
  async listByAuthor(authorId: Types.ObjectId, query: ListQueryDto): Promise<Paginated<PostSummaryDto>> {
    return this.publishedPage({ authorId, status: PostStatus.PUBLISHED, isHidden: false }, query);
  }

  /** Everything the public may see: published, not hidden (GEN-10), author not deactivated (A-50). */
  private async publicFilter(): Promise<QueryFilter<Post>> {
    return { status: PostStatus.PUBLISHED, isHidden: false, authorId: { $nin: await this.deactivatedUserIds() } };
  }

  private async publishedPage(
    filter: QueryFilter<Post>,
    query: ListQueryDto,
    fixedSort?: Record<string, SortOrder>,
  ): Promise<Paginated<PostSummaryDto>> {
    const options = {
      allowedSort: ['publishedAt', 'likeCount', 'commentCount', 'interactionScore'],
      defaultSort: '-publishedAt',
    };
    const page = fixedSort
      ? await this.pageWithSort(filter, query, fixedSort)
      : await paginate(this.postModel, filter, query, options);
    const items = page.items as LeanPost[];
    const authors = await this.authorsById(items.map((p) => p.authorId));
    return { ...page, items: items.map((p) => this.toSummary(p, authors)) };
  }

  /** Same envelope as paginate(), for the two-field search order that parseSort() can't express. */
  private async pageWithSort(
    filter: QueryFilter<Post>,
    query: ListQueryDto,
    sort: Record<string, SortOrder>,
  ): Promise<Paginated<LeanPost>> {
    const page = query.page ?? 1;
    const limit = query.limit;
    const [items, total] = await Promise.all([
      this.postModel
        .find(filter, { __v: 0 })
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<LeanPost[]>()
        .exec(),
      this.postModel.countDocuments(filter).exec(),
    ]);
    return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  /**
   * The post page. Guests and other users see only public posts. The author also sees their own drafts and
   * hidden posts; admins see everything (GEN-10). Anything else is 404, so drafts stay invisible (ACC-11).
   */
  async findOneForViewer(id: string, viewer: AuthUser | undefined): Promise<PostDetailDto> {
    const post = await this.postModel.findById(id, { __v: 0 }).lean<LeanPost>().exec();
    if (!post || !(await this.canView(post, viewer))) throw postNotFound();

    const isAdmin = viewer?.role === Role.ADMIN;
    // GEN-10: hidden comments are visible only to their author and to admins.
    const commentFilter: QueryFilter<Comment> = { postId: post._id };
    if (!isAdmin) {
      commentFilter.$or = viewer
        ? [{ isHidden: false }, { authorId: new Types.ObjectId(viewer.id) }]
        : [{ isHidden: false }];
    }
    const [comments, liked] = await Promise.all([
      this.commentModel.find(commentFilter, { __v: 0 }).sort({ createdAt: 1, _id: 1 }).lean<LeanComment[]>().exec(),
      viewer ? this.likeModel.exists({ postId: post._id, userId: new Types.ObjectId(viewer.id) }).exec() : null,
    ]);
    const authors = await this.authorsById([post.authorId, ...comments.map((c) => c.authorId)]);

    return {
      ...(post as unknown as PostDetailDto),
      author: authorOf(post.authorId, authors),
      comments: comments.map((c) => ({
        _id: c._id.toString(),
        author: authorOf(c.authorId, authors),
        body: c.body,
        isHidden: c.isHidden,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
      likedByMe: !!liked,
    };
  }

  // ---------- BLG-03 ----------

  async listMine(user: AuthUser, query: MyPostsQueryDto): Promise<Paginated<MyPostDto>> {
    const filter: QueryFilter<Post> = { authorId: new Types.ObjectId(user.id) };
    if (query.status) filter.status = query.status;
    const page = await paginate(this.postModel, filter, query, {
      allowedSort: ['createdAt', 'updatedAt', 'publishedAt', 'title', 'likeCount', 'commentCount'],
      defaultSort: '-createdAt',
      projection: 'title status createdAt updatedAt publishedAt tags likeCount commentCount isHidden',
    });
    return page as unknown as Paginated<MyPostDto>;
  }

  // ---------- BLG-04, BLG-08 ----------

  async update(id: string, user: AuthUser, dto: UpdatePostDto): Promise<PostDocument> {
    const post = await this.findOwnPost(id, user);
    if (dto.title !== undefined) post.title = dto.title;
    if (dto.body !== undefined) post.body = dto.body;
    if (dto.tags !== undefined) post.tags = dto.tags; // the schema setter normalizes them (BLG-08)
    if (dto.status !== undefined) {
      post.status = dto.status;
      // The date shown on the post is the first publication; republishing keeps it (A-802).
      if (dto.status === PostStatus.PUBLISHED && !post.publishedAt) post.publishedAt = new Date();
    }
    return post.save();
  }

  /** BLG-04: the author deletes the post together with its comments and likes, in one transaction. */
  async remove(id: string, user: AuthUser): Promise<void> {
    const post = await this.findOwnPost(id, user);
    await this.deleteWithCleanup(post, ReportStatus.CONTENT_DELETED);
  }

  /**
   * Deletes a post with its comments and likes in one transaction, then its image files, then closes the open
   * reports about the post and its comments (GEN-10, A-806). Used by the author (BLG-04) and by admins.
   */
  async deleteWithCleanup(post: PostDocument, reportStatus: ReportStatus, admin?: AuthUser): Promise<void> {
    const commentIds = (await this.commentModel.find({ postId: post._id }, { _id: 1 }).lean().exec()).map((c) => c._id);
    const session = await this.postModel.db.startSession();
    try {
      await session.withTransaction(async () => {
        await this.commentModel.deleteMany({ postId: post._id }, { session });
        await this.likeModel.deleteMany({ postId: post._id }, { session });
        await this.postModel.deleteOne({ _id: post._id }, { session });
      });
    } finally {
      await session.endSession();
    }
    // Files are removed after the commit: a failed transaction must not lose the images.
    for (const image of post.images) {
      await this.uploads
        .deleteImageFile(image.url)
        .catch((error: Error) => this.logger.warn(`Could not delete ${image.url}: ${error.message}`));
    }
    await this.reports.closeOpenReports(ContentType.POST, [post._id], reportStatus, admin);
    await this.reports.closeOpenReports(ContentType.COMMENT, commentIds, reportStatus, admin);
  }

  // ---------- BLG-10 ----------

  /**
   * Adds an image to the author's post (GEN-08: JPG or PNG, at most 5 MB, at most 5 per post). The push is
   * conditional on the post still having fewer than 5 images, so two uploads at once can't make a sixth.
   */
  async addImage(id: string, user: AuthUser, file: Express.Multer.File | undefined): Promise<PostDocument> {
    const post = await this.findOwnPost(id, user);
    this.uploads.assertImageCapacity(post.images.length, MAX_IMAGES_PER_ENTITY, 'post');
    const image = await this.uploads.saveImage(file);
    const updated = await this.postModel
      .findOneAndUpdate(
        { _id: post._id, authorId: post.authorId, [`images.${MAX_IMAGES_PER_ENTITY - 1}`]: { $exists: false } },
        { $push: { images: image } },
        { new: true },
      )
      .exec();
    if (!updated) {
      await this.uploads.deleteImageFile(image.url);
      this.uploads.assertImageCapacity(MAX_IMAGES_PER_ENTITY, MAX_IMAGES_PER_ENTITY, 'post');
    }
    return updated as PostDocument;
  }

  /** Removes one image from the author's post and deletes its file. */
  async removeImage(id: string, imageId: string, user: AuthUser): Promise<PostDocument> {
    const post = await this.findOwnPost(id, user);
    const image = post.images.find((i) => i._id.toString() === imageId);
    if (!image) throw new NotFoundException({ code: 'IMAGE_NOT_FOUND', message: 'Image not found on this post' });
    const updated = await this.postModel
      .findOneAndUpdate({ _id: post._id }, { $pull: { images: { _id: image._id } } }, { new: true })
      .exec();
    await this.uploads
      .deleteImageFile(image.url)
      .catch((error: Error) => this.logger.warn(`Could not delete ${image.url}: ${error.message}`));
    return updated as PostDocument;
  }

  // ---------- Helpers ----------

  /**
   * BLG-05, BLG-06: comments and likes go only on published, visible posts. A post the user can't see is 404;
   * their own draft or hidden post is 409 POST_NOT_PUBLISHED.
   */
  async findPostForInteraction(id: string, user: AuthUser): Promise<PostDocument> {
    const post = await this.postModel.findById(id).exec();
    if (!post || !(await this.canView(post, user))) throw postNotFound();
    if (post.status !== PostStatus.PUBLISHED || post.isHidden) {
      throw new ConflictException({
        code: 'POST_NOT_PUBLISHED',
        message: 'Only published posts can be commented on or liked',
      });
    }
    return post;
  }

  /**
   * Loads a post for its author. Someone who can't see the post gets 404 (drafts stay private);
   * someone who can see it but isn't the author gets 403 (BLG-04: only the author edits or deletes).
   */
  async findOwnPost(id: string, user: AuthUser): Promise<PostDocument> {
    const post = await this.postModel.findById(id).exec();
    if (!post) throw postNotFound();
    if (post.authorId.toString() !== user.id) {
      if (await this.canView(post, user)) {
        throw new ForbiddenException({
          code: 'NOT_POST_AUTHOR',
          message: 'Only the author can edit or delete this post',
        });
      }
      throw postNotFound();
    }
    return post;
  }

  async canView(post: Pick<Post, 'authorId' | 'status' | 'isHidden'>, viewer: AuthUser | undefined): Promise<boolean> {
    if (viewer?.role === Role.ADMIN) return true;
    if (viewer && post.authorId.toString() === viewer.id) return true;
    if (post.status !== PostStatus.PUBLISHED || post.isHidden) return false;
    const author = await this.userModel.findById(post.authorId, { status: 1 }).lean().exec();
    return !!author && author.status !== AccountStatus.DEACTIVATED;
  }

  /** A-50: posts of deactivated accounts are left out of public queries. */
  async deactivatedUserIds(): Promise<Types.ObjectId[]> {
    const users = await this.userModel.find({ status: AccountStatus.DEACTIVATED }, { _id: 1 }).lean().exec();
    return users.map((u) => u._id);
  }

  async authorsById(ids: Types.ObjectId[]): Promise<Map<string, PostAuthorDto>> {
    const unique = [...new Set(ids.map((id) => id.toString()))].map((id) => new Types.ObjectId(id));
    const users = await this.userModel
      .find({ _id: { $in: unique } }, { name: 1, status: 1 })
      .lean()
      .exec();
    return new Map(
      users.map((u) => [
        u._id.toString(),
        u.status === AccountStatus.DEACTIVATED
          ? { id: null, name: DELETED_USER_NAME }
          : { id: u._id.toString(), name: u.name },
      ]),
    );
  }

  private toSummary(post: LeanPost, authors: Map<string, PostAuthorDto>): PostSummaryDto {
    return {
      _id: post._id.toString(),
      title: post.title,
      author: authorOf(post.authorId, authors),
      publishedAt: post.publishedAt as Date,
      excerpt: excerptOf(post.body),
      tags: post.tags,
      coverImageUrl: post.images[0]?.url ?? null,
      likeCount: post.likeCount,
      commentCount: post.commentCount,
    };
  }
}

export function postNotFound(): NotFoundException {
  return new NotFoundException({ code: 'POST_NOT_FOUND', message: 'Post not found' });
}

export function authorOf(id: Types.ObjectId, authors: Map<string, PostAuthorDto>): PostAuthorDto {
  return authors.get(id.toString()) ?? { id: null, name: DELETED_USER_NAME };
}

/** A-801: the first 200 characters of the body, cut at a word boundary when possible. */
export function excerptOf(body: string): string {
  if (body.length <= POST_EXCERPT_LENGTH) return body;
  const cut = body.slice(0, POST_EXCERPT_LENGTH);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > POST_EXCERPT_LENGTH / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
