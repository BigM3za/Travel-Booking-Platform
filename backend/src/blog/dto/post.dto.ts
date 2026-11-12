// Owner: Member 8. Request and response shapes for posts: BLG-01, BLG-02, BLG-03, BLG-04, BLG-08.
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsMongoId, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { ListQueryDto } from '../../common/dto/list-query.dto';
import { LIMITS } from '../../common/constants';
import { PostStatus } from '../../common/enums';

export const POST_TITLE_MAX = 200;
export const POST_BODY_MAX = 20000;
/** A-801: length of the excerpt shown in lists and search. */
export const POST_EXCERPT_LENGTH = 200;

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimEach = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value;

// ---------- Requests ----------

export class CreatePostDto {
  @ApiProperty({ example: 'Three days in Luxor', maxLength: POST_TITLE_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_TITLE_MAX)
  title: string;

  @ApiProperty({ example: 'We started at Karnak Temple at sunrise...', maxLength: POST_BODY_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_BODY_MAX)
  body: string;

  @ApiPropertyOptional({
    description:
      'BLG-08: at most 5 tags, each at most 30 characters. Stored trimmed, lowercase and without duplicates.',
    example: ['egypt', 'luxor', 'history'],
    type: [String],
  })
  @IsOptional()
  @Transform(trimEach)
  @IsArray()
  @ArrayMaxSize(LIMITS.postTagsMax)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(LIMITS.tagLengthMax, { each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'BLG-01: save as DRAFT (only you see it) or PUBLISHED (public). Default DRAFT.',
    enum: PostStatus,
    example: PostStatus.PUBLISHED,
  })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;
}

/** BLG-04, BLG-08: every field is optional; send only what changes. */
export class UpdatePostDto {
  @ApiPropertyOptional({ example: 'Three days in Luxor (updated)', maxLength: POST_TITLE_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_TITLE_MAX)
  title?: string;

  @ApiPropertyOptional({ example: 'Updated story...', maxLength: POST_BODY_MAX })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(POST_BODY_MAX)
  body?: string;

  @ApiPropertyOptional({
    description: 'BLG-08: replaces the whole tag list. Send [] to remove all tags.',
    example: ['egypt', 'nile'],
    type: [String],
  })
  @IsOptional()
  @Transform(trimEach)
  @IsArray()
  @ArrayMaxSize(LIMITS.postTagsMax)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(LIMITS.tagLengthMax, { each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Publish a draft, or move a published post back to DRAFT (A-802).',
    enum: PostStatus,
  })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;
}

export class PostsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'BLG-02: only posts with this tag (case-insensitive).', example: 'egypt' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(LIMITS.tagLengthMax)
  tag?: string;

  @ApiPropertyOptional({
    description:
      'BLG-09: keyword searched in title, tags and author name (case-insensitive, part of a word is enough). ' +
      'Results are ordered by interaction score (likes + comments), newest first on ties. No match gives items: [].',
    example: 'luxor',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description:
      'Sort: publishedAt, likeCount, commentCount or interactionScore. Default "-publishedAt" (newest first), ' +
      'or interaction score then newest when q is given.',
    example: '-publishedAt',
  })
  declare sort?: string;
}

/** BLG-08: the posts of a tag. Pagination and sort as GET /api/posts. */
export class TagPostsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({
    description: 'Sort: publishedAt (default "-publishedAt"), likeCount, commentCount or interactionScore.',
    example: '-publishedAt',
  })
  declare sort?: string;
}

export class TagParamDto {
  @ApiProperty({ example: 'egypt', maxLength: LIMITS.tagLengthMax })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(LIMITS.tagLengthMax)
  tag: string;
}

export class ImageParamsDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  @IsMongoId()
  id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60111' })
  @IsMongoId()
  imageId: string;
}

export class MyPostsQueryDto extends ListQueryDto {
  @ApiPropertyOptional({ description: 'BLG-03: only drafts or only published posts.', enum: PostStatus })
  @IsOptional()
  @IsEnum(PostStatus)
  status?: PostStatus;

  @ApiPropertyOptional({
    description: 'Sort: createdAt (default "-createdAt"), updatedAt, publishedAt, title, likeCount or commentCount.',
    example: '-createdAt',
  })
  declare sort?: string;
}

// ---------- Responses ----------

export class PostAuthorDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60789', nullable: true, description: 'null if the account was deleted.' })
  id: string | null;

  @ApiProperty({ example: 'Sara Ali', description: '"Deleted user" for a deactivated account (A-50).' })
  name: string;
}

export class PostImageDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60111' })
  _id: string;

  @ApiProperty({ example: '/uploads/3f1c9a0b.png' })
  url: string;

  @ApiProperty({ example: 'image/png' })
  mimeType: string;

  @ApiProperty({ example: 182044 })
  sizeBytes: number;

  @ApiProperty({ example: 'karnak.png' })
  originalName: string;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  uploadedAt: Date;
}

/** The full post, as returned to its author after create or edit. */
export class PostDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  _id: string;

  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60789' })
  authorId: string;

  @ApiProperty({ example: 'Three days in Luxor' })
  title: string;

  @ApiProperty({ example: 'We started at Karnak Temple at sunrise...' })
  body: string;

  @ApiProperty({ example: ['egypt', 'luxor'], type: [String] })
  tags: string[];

  @ApiProperty({ type: [PostImageDto] })
  images: PostImageDto[];

  @ApiProperty({ enum: PostStatus, example: PostStatus.PUBLISHED })
  status: PostStatus;

  @ApiProperty({
    example: '2026-11-12T10:00:00.000Z',
    nullable: true,
    description: 'Set the first time the post is published.',
  })
  publishedAt: Date | null;

  @ApiProperty({ example: 0 })
  likeCount: number;

  @ApiProperty({ example: 0 })
  commentCount: number;

  @ApiProperty({ example: false, description: 'Hidden by an admin (GEN-10). Only you and admins see it.' })
  isHidden: boolean;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  updatedAt: Date;
}

/** BLG-02: one item of the public list. */
export class PostSummaryDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  _id: string;

  @ApiProperty({ example: 'Three days in Luxor' })
  title: string;

  @ApiProperty({ type: PostAuthorDto })
  author: PostAuthorDto;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  publishedAt: Date;

  @ApiProperty({
    example: 'We started at Karnak Temple at sunrise...',
    description: 'First 200 characters of the body.',
  })
  excerpt: string;

  @ApiProperty({ example: ['egypt', 'luxor'], type: [String] })
  tags: string[];

  @ApiProperty({ example: '/uploads/3f1c9a0b.png', nullable: true, description: 'The first image, if any.' })
  coverImageUrl: string | null;

  @ApiProperty({ example: 4 })
  likeCount: number;

  @ApiProperty({ example: 2 })
  commentCount: number;
}

/** BLG-03: one of my posts, drafts included. */
export class MyPostDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60123' })
  _id: string;

  @ApiProperty({ example: 'Three days in Luxor' })
  title: string;

  @ApiProperty({ enum: PostStatus, example: PostStatus.DRAFT })
  status: PostStatus;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z', nullable: true })
  publishedAt: Date | null;

  @ApiProperty({ example: '2026-11-12T10:00:00.000Z' })
  updatedAt: Date;

  @ApiProperty({ example: ['egypt'], type: [String] })
  tags: string[];

  @ApiProperty({ example: 4 })
  likeCount: number;

  @ApiProperty({ example: 2 })
  commentCount: number;

  @ApiProperty({ example: false })
  isHidden: boolean;
}

export class PostCommentDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60aaa' })
  _id: string;

  @ApiProperty({ type: PostAuthorDto })
  author: PostAuthorDto;

  @ApiProperty({ example: 'Great tips, thanks!' })
  body: string;

  @ApiProperty({ example: false })
  isHidden: boolean;

  @ApiProperty({ example: '2026-11-12T11:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-11-12T11:00:00.000Z' })
  updatedAt: Date;
}

/** BLG-02: the post page. */
export class PostDetailDto extends PostDto {
  @ApiProperty({ type: PostAuthorDto })
  author: PostAuthorDto;

  @ApiProperty({ type: [PostCommentDto], description: 'Comments in chronological order (BLG-05).' })
  comments: PostCommentDto[];

  @ApiProperty({
    example: false,
    description: 'Whether the logged-in user likes this post (false for guests).',
  })
  likedByMe: boolean;
}

export class AuthorItineraryDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60999' })
  _id: string;

  @ApiProperty({ example: 'Winter in Egypt' })
  title: string;

  @ApiProperty({ example: ['EG'], type: [String] })
  countries: string[];

  @ApiProperty({ example: '2026-12-10T00:00:00.000Z' })
  startDate: Date;

  @ApiProperty({ example: 7 })
  dayCount: number;
}

export class AuthorPostsPageDto {
  @ApiProperty({ type: [PostSummaryDto] })
  items: PostSummaryDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 3 })
  total: number;

  @ApiProperty({ example: 1 })
  totalPages: number;
}

/** BLG-12: the public author page. */
export class AuthorPageDto {
  @ApiProperty({ example: '6720f1c2a1b2c3d4e5f60789' })
  id: string;

  @ApiProperty({ example: 'Sara Ali' })
  name: string;

  @ApiProperty({ example: '2026-10-01T09:00:00.000Z', description: 'When the account was created.' })
  joinedAt: Date;

  @ApiProperty({ type: AuthorPostsPageDto, description: 'Published posts, newest first (page and limit apply here).' })
  posts: AuthorPostsPageDto;

  @ApiProperty({ type: [AuthorItineraryDto], description: 'Public itineraries (ITN-20), newest first, at most 50.' })
  itineraries: AuthorItineraryDto[];
}
