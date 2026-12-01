// Owner: Member 8. Blog types, mirroring the backend DTOs (backend/src/blog/dto). Ids are always `id`: the API
// helpers turn every `_id` into `id` (lib/api/normalize.ts).
import type { Paginated } from '@/lib/api/types';

export type PostStatus = 'DRAFT' | 'PUBLISHED';

/** PostAuthorDto: `id` is null and `name` is "Deleted user" for a deactivated account (A-50). */
export interface PostAuthor {
  id: string | null;
  name: string;
}

export interface PostImage {
  id: string;
  /** e.g. /uploads/3f1c9a0b.png: served on our own origin (Next.js forwards /uploads). */
  url: string;
  mimeType: string;
  sizeBytes: number;
  originalName: string;
  uploadedAt: string;
}

/** BLG-02, BLG-09: one item of GET /api/posts and GET /api/tags/:tag/posts. */
export interface PostSummary {
  id: string;
  title: string;
  author: PostAuthor;
  publishedAt: string;
  excerpt: string;
  tags: string[];
  coverImageUrl: string | null;
  likeCount: number;
  commentCount: number;
}

/** PostDto: the full post, returned to its author after create or edit. */
export interface Post {
  id: string;
  authorId: string;
  title: string;
  body: string;
  tags: string[];
  images: PostImage[];
  status: PostStatus;
  publishedAt: string | null;
  likeCount: number;
  commentCount: number;
  /** GEN-10: hidden by an admin; only the author and admins see it. */
  isHidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PostComment {
  id: string;
  author: PostAuthor;
  body: string;
  isHidden: boolean;
  createdAt: string;
  updatedAt: string;
}

/** BLG-02: GET /api/posts/:id. */
export interface PostDetail extends Post {
  author: PostAuthor;
  /** Chronological (BLG-05). Hidden comments only reach their author and admins (GEN-10). */
  comments: PostComment[];
  /** false for guests. */
  likedByMe: boolean;
}

/** BLG-03: one item of GET /api/posts/mine. */
export interface MyPost {
  id: string;
  title: string;
  status: PostStatus;
  createdAt: string;
  publishedAt: string | null;
  updatedAt: string;
  tags: string[];
  likeCount: number;
  commentCount: number;
  isHidden: boolean;
}

/** BLG-05, BLG-07: POST /api/posts/:id/comments and PATCH /api/comments/:id. */
export interface CommentResult extends PostComment {
  postId: string;
}

/** BLG-06: POST and DELETE /api/posts/:id/like. */
export interface LikeStatus {
  postId: string;
  liked: boolean;
  likeCount: number;
}

export interface AuthorItinerary {
  id: string;
  title: string;
  countries: string[];
  startDate: string;
  dayCount: number;
}

/** BLG-12: GET /api/authors/:id. */
export interface AuthorPage {
  id: string;
  name: string;
  joinedAt: string;
  posts: Paginated<PostSummary>;
  itineraries: AuthorItinerary[];
}
