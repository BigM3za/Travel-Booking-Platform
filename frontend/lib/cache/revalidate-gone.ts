'use server';
// Owner: Member 1. ACC-12, ITN-20, BLG-02, A-69: drop the cached copy of public ISR pages whose content is no
// longer public.
//
// After a traveller deactivates their account (ACC-12), their published posts, public itineraries and author
// page must disappear at once. Those pages are ISR (/blog/[id], /explore/[id], /authors/[id]), so a cached copy
// would otherwise stay up to 60 seconds. Deactivation revokes every session, so a "signed-in only" refresh (like
// revalidateBlogPages or revalidateItineraryPages) can't run afterwards. This one needs no session instead, and is
// still safe: it clears a page only if the backend now answers 404 for it, so nobody can use it to refresh a page
// that is still public. It never changes data.
//
//   const pages = await collect ids while still signed in;
//   await apiClient.delete('/users/me', ...);
//   await revalidatePagesThatAreGone({ itineraryIds, postIds, authorId });
import { revalidatePath } from 'next/cache';
import { isApiError } from '../api/errors';
import { publicFetch } from '../api/public-fetch';

const OBJECT_ID = /^[a-f\d]{24}$/i;
/** At most this many ids per call, so one call can't make an unbounded number of backend requests. */
const MAX_IDS = 100;

function validIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return [...new Set(ids.filter((id): id is string => typeof id === 'string' && OBJECT_ID.test(id)))].slice(0, MAX_IDS);
}

/** True only when the backend's public endpoint answers 404 (uncached request). */
async function isGone(path: string): Promise<boolean> {
  try {
    await publicFetch(path);
    return false;
  } catch (error) {
    return isApiError(error) && error.isNotFound;
  }
}

export async function revalidatePagesThatAreGone(input: {
  itineraryIds?: string[];
  postIds?: string[];
  authorId?: string;
}): Promise<number> {
  const targets = [
    ...validIds(input?.itineraryIds).map((id) => ({ api: `/itineraries/public/${id}`, page: `/explore/${id}` })),
    ...validIds(input?.postIds).map((id) => ({ api: `/posts/${id}`, page: `/blog/${id}` })),
    ...validIds(input?.authorId ? [input.authorId] : []).map((id) => ({ api: `/authors/${id}`, page: `/authors/${id}` })),
  ].slice(0, MAX_IDS);

  let cleared = 0;
  for (const target of targets) {
    if (await isGone(target.api)) {
      revalidatePath(target.page);
      cleared += 1;
    }
  }
  return cleared;
}
