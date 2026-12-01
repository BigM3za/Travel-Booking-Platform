// Owner: Member 8. BLG-03: the author's own posts, drafts included, with title, status, dates, like count and
// comment count, and posts an admin hid (GEN-10: the author still sees them). SSR: private data read with the
// user's cookies on every request (never cached); the tab and page live in the URL (?status=drafts&page=2).
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { LocalTime } from '@/components/ui/format';
import { Pagination } from '@/components/ui/pagination';
import { EmptyState } from '@/components/ui/states';
import { TabLinks } from '@/components/ui/tab-links';
import {
  MY_POSTS_TABS,
  isPubliclyVisible,
  myPostBadges,
  myPostsStatus,
  myPostsTabHref,
  plural,
  readMyPostsTab,
} from '@/components/blog/blog-utils';
import { DeletePostButton } from '@/components/blog/delete-post-button';
import { TagList } from '@/components/blog/tag-list';
import type { MyPost } from '@/components/blog/types';
import { readListParams } from '@/lib/api/pagination';
import { serverFetch } from '@/lib/api/server-fetch';
import type { Paginated } from '@/lib/api/types';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'My posts', robots: { index: false } };

const EMPTY = {
  all: { title: 'You have no posts yet', description: 'Write about a trip, a tip or a place you loved.' },
  drafts: { title: 'No drafts', description: 'Posts you save as drafts appear here. Only you can see them.' },
  published: { title: 'Nothing published yet', description: 'Publish a post to share it on the blog.' },
};

export default async function MyPostsPage({ searchParams }: PageProps<'/blog/mine'>) {
  const user = await requireRole('USER');
  const params = await searchParams;
  const tab = readMyPostsTab(params.status);
  const { page } = readListParams(params);
  const data = await serverFetch<Paginated<MyPost>>('/posts/mine', { query: { status: myPostsStatus(tab), page } });

  return (
    <PageContainer>
      <PageHeader
        title="My posts"
        description="Your drafts and published posts. Drafts and hidden posts are visible only to you."
        actions={
          <>
            <ButtonLink href={`/authors/${user.id}`} variant="secondary">
              My author page
            </ButtonLink>
            <ButtonLink href="/blog/new">Write a post</ButtonLink>
          </>
        }
      />
      <TabLinks
        label="Post status"
        className="mb-5"
        items={MY_POSTS_TABS.map((item) => ({ href: myPostsTabHref(item.tab), label: item.label, active: item.tab === tab }))}
      />

      {data.items.length === 0 ? (
        data.total > 0 ? (
          <EmptyState
            title="No posts on this page"
            action={<ButtonLink href={myPostsTabHref(tab)} variant="secondary">Go to the first page</ButtonLink>}
          />
        ) : (
          <EmptyState
            title={EMPTY[tab].title}
            description={EMPTY[tab].description}
            action={<ButtonLink href="/blog/new">Write a post</ButtonLink>}
          />
        )
      ) : (
        <>
          <p className="mb-3 text-sm text-muted">{plural(data.total, 'post')}</p>
          <ul className="space-y-3">
            {data.items.map((post) => (
              <li key={post.id}>
                <MyPostRow post={post} authorId={user.id} />
              </li>
            ))}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} pathname="/blog/mine" searchParams={params} label="Post pages" />
        </>
      )}
    </PageContainer>
  );
}

function MyPostRow({ post, authorId }: { post: MyPost; authorId: string }) {
  const visible = isPubliclyVisible(post);
  return (
    <Card className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {myPostBadges(post).map((badge) => (
            <Badge key={badge.label} tone={badge.tone}>
              {badge.label}
            </Badge>
          ))}
        </div>
        <h2 className="text-base font-semibold break-words">
          {visible ? (
            <Link href={`/blog/${post.id}`} className="hover:text-primary hover:underline">
              {post.title}
            </Link>
          ) : (
            <Link href={`/blog/${post.id}/edit`} className="hover:text-primary hover:underline">
              {post.title}
            </Link>
          )}
        </h2>
        <p className="text-sm text-muted">
          {post.publishedAt ? (
            <>
              Published <LocalTime value={post.publishedAt} style="date" timeZone="UTC" />
            </>
          ) : (
            <>
              Created <LocalTime value={post.createdAt} style="date" timeZone="UTC" />
            </>
          )}
          {' · '}updated <LocalTime value={post.updatedAt} style="date" timeZone="UTC" />
          {' · '}
          {plural(post.likeCount, 'like')} · {plural(post.commentCount, 'comment')}
        </p>
        <TagList tags={post.tags} />
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <ButtonLink href={`/blog/${post.id}/edit`} variant="secondary" size="sm">
          Edit
        </ButtonLink>
        <DeletePostButton postId={post.id} authorId={authorId} title={post.title} size="sm" />
      </div>
    </Card>
  );
}
