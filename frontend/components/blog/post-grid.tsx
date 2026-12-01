// Owner: Member 8. A page of published posts with its pagination and empty state (BLG-02, BLG-08, BLG-09).
// Server-compatible: the page number lives in the URL.
import type { ReactNode } from 'react';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import type { SearchParams } from '@/lib/api/pagination';
import type { Paginated } from '@/lib/api/types';
import { PostCard } from './post-card';
import type { PostSummary } from './types';

export function PostGrid({
  data,
  pathname,
  searchParams,
  empty,
  showAuthor = true,
}: {
  data: Paginated<PostSummary>;
  pathname: string;
  searchParams: SearchParams;
  empty: { title: string; description?: ReactNode; action?: ReactNode };
  showAuthor?: boolean;
}) {
  if (data.items.length === 0) {
    return data.total > 0 ? (
      <EmptyState title="No posts on this page" description={`This list has ${data.totalPages} page${data.totalPages === 1 ? '' : 's'}.`} />
    ) : (
      <EmptyState title={empty.title} description={empty.description} action={empty.action} />
    );
  }
  return (
    <>
      <p className="mb-3 text-sm text-muted">
        {data.total} post{data.total === 1 ? '' : 's'}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.items.map((post) => (
          <li key={post.id}>
            <PostCard post={post} showAuthor={showAuthor} />
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} pathname={pathname} searchParams={searchParams} label="Post pages" />
    </>
  );
}
