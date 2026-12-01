// Owner: Member 8. BLG-12: the public author page: name, join date, published posts and public itineraries
// (Member 7's data, read by the backend).
//
// ISR (work plan): the page is the same for every visitor, so it is cached and refreshed at most every 60
// seconds, and at once when the author changes a post (revalidateBlogPages). publicFetch sends no cookies.
// Deactivated accounts have no page (404, A-50).
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { LocalTime } from '@/components/ui/format';
import { EmptyState } from '@/components/ui/states';
import { BLOG_REVALIDATE_SECONDS, isObjectId, plural } from '@/components/blog/blog-utils';
import { MoreAuthorPosts } from '@/components/blog/more-author-posts';
import { PostCard } from '@/components/blog/post-card';
import type { AuthorPage as AuthorPageData } from '@/components/blog/types';
import { publicFetch } from '@/lib/api/public-fetch';

// Must be a literal for Next.js: BLOG_REVALIDATE_SECONDS (60).
export const revalidate = 60;

/** Posts per page on the author page. */
const POSTS_PER_PAGE = 10;

export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

const getAuthor = cache(async (id: string): Promise<AuthorPageData> => {
  if (!isObjectId(id)) notFound();
  return publicFetch<AuthorPageData>(`/authors/${id}`, {
    query: { page: 1, limit: POSTS_PER_PAGE },
    revalidate: BLOG_REVALIDATE_SECONDS,
    notFoundOn404: true,
  });
});

export async function generateMetadata({ params }: PageProps<'/authors/[id]'>): Promise<Metadata> {
  const author = await getAuthor((await params).id);
  return {
    title: `${author.name}: travel stories`,
    description: `Travel posts and public itineraries by ${author.name}: ${plural(author.posts.total, 'post')} and ${plural(author.itineraries.length, 'itinerary')}.`,
    alternates: { canonical: `/authors/${author.id}` },
  };
}

export default async function AuthorPage({ params }: PageProps<'/authors/[id]'>) {
  const author = await getAuthor((await params).id);

  return (
    <PageContainer>
      <PageHeader
        title={author.name}
        description={
          <>
            Member since <LocalTime value={author.joinedAt} style="date" timeZone="UTC" /> · {plural(author.posts.total, 'published post')}
          </>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
        <section aria-labelledby="author-posts">
          <h2 id="author-posts" className="mb-3 text-lg font-semibold">
            Posts
          </h2>
          {author.posts.items.length === 0 ? (
            <EmptyState title="No posts yet" description={`${author.name} hasn't published a post yet.`} />
          ) : (
            <>
              <ul className="grid gap-4 sm:grid-cols-2">
                {author.posts.items.map((post) => (
                  <li key={post.id}>
                    <PostCard post={post} showAuthor={false} />
                  </li>
                ))}
              </ul>
              <MoreAuthorPosts authorId={author.id} limit={POSTS_PER_PAGE} totalPages={author.posts.totalPages} />
            </>
          )}
        </section>

        <section aria-labelledby="author-itineraries">
          <h2 id="author-itineraries" className="mb-3 text-lg font-semibold">
            Public itineraries
          </h2>
          {author.itineraries.length === 0 ? (
            <EmptyState title="No public itineraries" description="Itineraries this traveller shares will appear here." />
          ) : (
            <ul className="space-y-3">
              {author.itineraries.map((itinerary) => (
                <li key={itinerary.id}>
                  <Card className="p-4 sm:p-4">
                    <h3 className="font-medium">
                      <Link href={`/explore/${itinerary.id}`} className="hover:text-primary hover:underline">
                        {itinerary.title}
                      </Link>
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      {plural(itinerary.dayCount, 'day')} · from <LocalTime value={itinerary.startDate} style="date" timeZone="UTC" />
                      {itinerary.countries.length > 0 && <> · {itinerary.countries.join(', ')}</>}
                    </p>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
