// Owner: Member 8. BLG-08: the published posts with a tag (what a click on a tag shows). SSR: always current,
// paginated in the URL (?page=), shareable. Public data: publicFetch sends no cookies.
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { BLOG_LIMITS, readBlogListState } from '@/components/blog/blog-utils';
import { PostGrid } from '@/components/blog/post-grid';
import type { PostSummary } from '@/components/blog/types';
import { publicFetch } from '@/lib/api/public-fetch';
import type { Paginated } from '@/lib/api/types';
import { notFound } from 'next/navigation';

/** The tag from the URL: decoded once, trimmed, lowercase (tags are stored lowercase, BLG-08). */
function readTag(raw: string): string {
  let tag = raw;
  try {
    tag = decodeURIComponent(raw);
  } catch {
    // already decoded, or a stray "%": use it as it is
  }
  return tag.trim().toLowerCase();
}

export async function generateMetadata({ params }: PageProps<'/blog/tags/[tag]'>): Promise<Metadata> {
  const tag = readTag((await params).tag);
  return {
    title: `Posts tagged #${tag}`,
    description: `Travel stories and tips tagged #${tag} on our community blog.`,
  };
}

export default async function TagPage({ params, searchParams }: PageProps<'/blog/tags/[tag]'>) {
  const tag = readTag((await params).tag);
  // The backend refuses an empty tag or one longer than 30 characters (400): no such tag page exists.
  if (!tag || tag.length > BLOG_LIMITS.tagLengthMax) notFound();
  const query = await searchParams;
  const { page } = readBlogListState(query);
  const data = await publicFetch<Paginated<PostSummary>>(`/tags/${encodeURIComponent(tag)}/posts`, { query: { page } });

  return (
    <PageContainer>
      <PageHeader
        title={`#${tag}`}
        description="Published posts with this tag, newest first."
        actions={<ButtonLink href="/blog" variant="secondary">All posts</ButtonLink>}
      />
      <PostGrid
        data={data}
        pathname={`/blog/tags/${encodeURIComponent(tag)}`}
        searchParams={query}
        empty={{
          title: 'No posts with this tag',
          description: (
            <>
              Nobody has published a post tagged #{tag} yet. <Link href="/blog" className="text-primary hover:underline">Browse all posts</Link>.
            </>
          ),
        }}
      />
    </PageContainer>
  );
}
