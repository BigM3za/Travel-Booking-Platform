// Owner: Member 8. BLG-02, BLG-09: published posts, newest first, with keyword search (title, tags, author
// name) and a tag filter. SSR: the search lives in the URL (?q=&tag=&page=), so every result page is
// server-rendered, shareable and indexable, and always current. Public data: publicFetch sends no cookies.
import type { Metadata } from 'next';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { BlogSearchForm } from '@/components/blog/blog-search-form';
import { readBlogListState, tagHref } from '@/components/blog/blog-utils';
import { PostGrid } from '@/components/blog/post-grid';
import type { PostSummary } from '@/components/blog/types';
import { publicFetch } from '@/lib/api/public-fetch';
import type { Paginated } from '@/lib/api/types';
import Link from 'next/link';

export async function generateMetadata({ searchParams }: PageProps<'/blog'>): Promise<Metadata> {
  const { q, tag } = readBlogListState(await searchParams);
  const title = q ? `Blog search: ${q}` : tag ? `Blog posts tagged #${tag}` : 'Travel blog';
  return {
    title,
    description: 'Travel stories, tips and photos from our community of travellers. Search by keyword, tag or author.',
  };
}

export default async function BlogPage({ searchParams }: PageProps<'/blog'>) {
  const params = await searchParams;
  const { q, tag, page } = readBlogListState(params);
  // BLG-09: with a keyword the backend orders by interaction score (likes + comments), then newest.
  const data = await publicFetch<Paginated<PostSummary>>('/posts', { query: { q, tag, page } });
  const searching = Boolean(q || tag);

  return (
    <PageContainer>
      <PageHeader
        title="Travel blog"
        description="Stories, tips and photos from fellow travellers."
        actions={<ButtonLink href="/blog/new">Write a post</ButtonLink>}
      />
      <BlogSearchForm q={q} tag={tag} />
      {searching && (
        <p className="mb-4 text-sm text-muted">
          {q && <>Results for “{q}”{tag ? ' ' : ''}</>}
          {tag && (
            <>
              tagged <Link href={tagHref(tag)} className="font-medium text-primary hover:underline">#{tag}</Link>
            </>
          )}
          {q && ', most liked and discussed first'}.{' '}
          <Link href="/blog" className="font-medium text-primary hover:underline">
            Clear search
          </Link>
        </p>
      )}
      <PostGrid
        data={data}
        pathname="/blog"
        searchParams={params}
        empty={
          searching
            ? { title: 'No results', description: 'No published post matches your search. Try another keyword or tag.' }
            : {
                title: 'No posts yet',
                description: 'Be the first to share a travel story.',
                action: <ButtonLink href="/blog/new">Write a post</ButtonLink>,
              }
        }
      />
    </PageContainer>
  );
}
