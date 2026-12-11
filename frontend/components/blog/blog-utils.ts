// Owner: Member 8. Pure blog helpers (no React, no Next.js), shared by the pages and unit-tested in
// tests/unit/blog-utils.test.ts. The limits mirror the backend (backend/src/common/constants.ts LIMITS and
// backend/src/blog/dto); they are a convenience: the backend checks everything again (GEN-13).
import { firstParam, type SearchParams } from '@/lib/api/pagination';
import type { MyPost, PostStatus } from './types';

/** backend POST_TITLE_MAX, POST_BODY_MAX, LIMITS.postTagsMax, LIMITS.tagLengthMax, LIMITS.commentMax. */
export const BLOG_LIMITS = {
  titleMax: 200,
  bodyMax: 20000,
  tagsMax: 5,
  tagLengthMax: 30,
  commentMax: 500,
  imagesMax: 5,
  reportReasonMax: 500,
  keywordMax: 100,
} as const;

/** ISR: published posts and author pages are cached at most this many seconds (work plan, Member 8). */
export const BLOG_REVALIDATE_SECONDS = 60;

/** A 24-hex Mongo ObjectId. Anything else can't be a post, so the page answers "not found" at once. */
export function isObjectId(value: string | undefined): value is string {
  return typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value);
}

/**
 * BLG-08: "Egypt, luxor , EGYPT" -> ["egypt", "luxor"]. Split on commas, trimmed, lowercase, no empties and no
 * duplicates: the same normalisation the backend stores (A-800), so the form shows what will be saved.
 */
export function parseTags(text: string): string[] {
  const tags: string[] = [];
  for (const raw of text.split(',')) {
    const tag = raw.trim().toLowerCase();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

/** The problem with a tag list, or null when it is fine (BLG-08: at most 5 tags of at most 30 characters). */
export function tagsProblem(tags: string[]): string | null {
  if (tags.length > BLOG_LIMITS.tagsMax) return `Use at most ${BLOG_LIMITS.tagsMax} tags (you have ${tags.length}).`;
  const long = tags.find((tag) => tag.length > BLOG_LIMITS.tagLengthMax);
  if (long) return `Each tag can be at most ${BLOG_LIMITS.tagLengthMax} characters ("${long.slice(0, 12)}…" is ${long.length}).`;
  return null;
}

/** The public blog list's state, read from the URL (/blog?q=&tag=&page=). */
export interface BlogListState {
  q?: string;
  tag?: string;
  page: number;
}

export function readBlogListState(params: SearchParams): BlogListState {
  const q = firstParam(params.q)?.trim().slice(0, BLOG_LIMITS.keywordMax);
  const tag = firstParam(params.tag)?.trim().toLowerCase().slice(0, BLOG_LIMITS.tagLengthMax);
  const page = Number(firstParam(params.page));
  return {
    q: q || undefined,
    tag: tag || undefined,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** /blog/tags/<tag>: the tag page link, safely encoded (tags may hold spaces or symbols). */
export function tagHref(tag: string): string {
  return `/blog/tags/${encodeURIComponent(tag)}`;
}

/** /authors/<id>, or null for a deleted author (no page, A-50). */
export function authorHref(author: { id: string | null }): string | null {
  return author.id ? `/authors/${author.id}` : null;
}

/** "1 like", "3 likes". */
export function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** A short plain-text description for SEO metadata (one line, at most `max` characters). */
export function metaDescription(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/** BLG-03: /blog/mine tabs. */
export type MyPostsTab = 'all' | 'drafts' | 'published';

export const MY_POSTS_TABS: { tab: MyPostsTab; label: string }[] = [
  { tab: 'all', label: 'All' },
  { tab: 'drafts', label: 'Drafts' },
  { tab: 'published', label: 'Published' },
];

export function readMyPostsTab(value: string | string[] | undefined): MyPostsTab {
  const tab = firstParam(value);
  return tab === 'drafts' || tab === 'published' ? tab : 'all';
}

export function myPostsStatus(tab: MyPostsTab): PostStatus | undefined {
  return tab === 'drafts' ? 'DRAFT' : tab === 'published' ? 'PUBLISHED' : undefined;
}

export function myPostsTabHref(tab: MyPostsTab): string {
  return tab === 'all' ? '/blog/mine' : `/blog/mine?status=${tab}`;
}

/**
 * Whether the public post page shows this post. Drafts and hidden posts are never public (GEN-10): the author
 * still sees them on /blog/mine and in the editor.
 */
export function isPubliclyVisible(post: Pick<MyPost, 'status' | 'isHidden'>): boolean {
  return post.status === 'PUBLISHED' && !post.isHidden;
}

/** The status label and badge tone of one of my posts (BLG-03, GEN-10). */
export function myPostBadges(post: Pick<MyPost, 'status' | 'isHidden'>): { label: string; tone: 'success' | 'neutral' | 'danger' }[] {
  const badges: { label: string; tone: 'success' | 'neutral' | 'danger' }[] = [
    post.status === 'PUBLISHED' ? { label: 'Published', tone: 'success' } : { label: 'Draft', tone: 'neutral' },
  ];
  if (post.isHidden) badges.push({ label: 'Hidden by an admin', tone: 'danger' });
  return badges;
}

/** The post editor's values sent to POST /api/posts or PATCH /api/posts/:id. */
export function postPayload(values: { title: string; body: string; tags: string }, status: PostStatus) {
  return { title: values.title.trim(), body: values.body.trim(), tags: parseTags(values.tags), status };
}
