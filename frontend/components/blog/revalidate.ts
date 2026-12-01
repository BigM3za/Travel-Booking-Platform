'use server';
// Owner: Member 8. On-demand ISR refresh for the cached public pages (/blog/[id], /authors/[id], and
// /explore/[id] for a moderated itinerary).
//
// The post page and the author page are ISR (revalidate every 60 s, work plan). After a change that must show
// at once (the author edits, publishes or deletes a post; an admin hides or deletes content, GEN-10: "hidden
// content disappears from public pages"), the client calls this AFTER the backend accepted the change, so the
// next visitor gets a fresh page instead of the cached one.
//
// It only drops cached copies of public pages: it never changes data. It still requires a signed-in account
// so anonymous visitors can't keep emptying the cache, and it accepts only well-formed ids.
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';
import { isObjectId } from './blog-utils';

export async function revalidateBlogPages(input: {
  postId?: string;
  authorId?: string | null;
  /** Admin moderation of a post: its author is unknown here, so every cached author page is refreshed. */
  allAuthors?: boolean;
  /** Admin moderation of an itinerary (Member 7's ISR page /explore/[id]). */
  itineraryId?: string;
}): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  if (isObjectId(input.postId)) revalidatePath(`/blog/${input.postId}`);
  if (isObjectId(input.authorId ?? undefined)) revalidatePath(`/authors/${input.authorId}`);
  if (input.allAuthors && user.role === 'ADMIN') revalidatePath('/authors/[id]', 'page');
  if (isObjectId(input.itineraryId) && user.role === 'ADMIN') revalidatePath(`/explore/${input.itineraryId}`);
}
