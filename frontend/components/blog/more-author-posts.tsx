'use client';
// Owner: Member 8. BLG-12: further pages of an author's published posts. The author page is ISR, and an ISR
// page can't read the query string (?page=) without becoming dynamic, so page 1 is in the cached HTML and the
// next pages load here on request (GET /api/authors/:id?page=, GEN-05).
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { PostCard } from './post-card';
import type { AuthorPage, PostSummary } from './types';

export function MoreAuthorPosts({ authorId, limit, totalPages }: { authorId: string; limit: number; totalPages: number }) {
  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [page, setPage] = useState(1);
  const [last, setLast] = useState(totalPages);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadMore() {
    setLoading(true);
    setError(null);
    try {
      const next = page + 1;
      const data = await apiClient.get<AuthorPage>(`/authors/${authorId}`, { query: { page: next, limit } });
      setPosts((current) => [...current, ...data.posts.items.filter((p) => !current.some((c) => c.id === p.id))]);
      setPage(next);
      setLast(data.posts.totalPages);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {posts.length > 0 && (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {posts.map((post) => (
            <li key={post.id}>
              <PostCard post={post} showAuthor={false} />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
      {page < last && (
        <div className="mt-4 flex justify-center">
          <Button variant="secondary" onClick={loadMore} loading={loading}>
            {error ? 'Try again' : 'Show more posts'}
          </Button>
        </div>
      )}
    </>
  );
}
