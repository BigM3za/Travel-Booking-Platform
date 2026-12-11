// Owner: Member 8. BLG-02, BLG-05 to BLG-07: a published post with SEO metadata; likes, comments and reports
// are client parts (components/blog/post-interactions.tsx).
//
// ISR (work plan): the post is the same for every visitor, so it is rendered once, cached and refreshed at most
// every 60 seconds; edits, unpublishing and admin hiding also refresh it at once (revalidateBlogPages). It is
// read with publicFetch (no cookies), so the cached page never holds anyone's private view. Drafts and hidden
// posts are 404 here (GEN-10); their author sees them on /blog/mine and in the editor (A-807).
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { PageContainer } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { BLOG_REVALIDATE_SECONDS, isObjectId, metaDescription } from '@/components/blog/blog-utils';
import { PostArticle } from '@/components/blog/post-article';
import { PostInteractions } from '@/components/blog/post-interactions';
import type { PostDetail } from '@/components/blog/types';
import { publicFetch } from '@/lib/api/public-fetch';

// Must be a literal for Next.js: BLOG_REVALIDATE_SECONDS (60).
export const revalidate = 60;

/** No post is rendered at build time; each is rendered on its first visit, then cached (ISR). */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

/** One backend request per render, shared by the metadata and the page. */
const getPost = cache(async (id: string): Promise<PostDetail> => {
  if (!isObjectId(id)) notFound();
  return publicFetch<PostDetail>(`/posts/${id}`, { revalidate: BLOG_REVALIDATE_SECONDS, notFoundOn404: true });
});

export async function generateMetadata({ params }: PageProps<'/blog/[id]'>): Promise<Metadata> {
  const post = await getPost((await params).id);
  const description = metaDescription(post.body);
  return {
    title: post.title,
    description,
    keywords: post.tags,
    authors: [{ name: post.author.name, url: post.author.id ? `/authors/${post.author.id}` : undefined }],
    alternates: { canonical: `/blog/${post.id}` },
    openGraph: {
      type: 'article',
      title: post.title,
      description,
      publishedTime: post.publishedAt ?? undefined,
      modifiedTime: post.updatedAt,
      authors: [post.author.name],
      tags: post.tags,
      images: post.images.slice(0, 1).map((image) => ({ url: image.url })),
    },
  };
}

export default async function PostPage({ params }: PageProps<'/blog/[id]'>) {
  const post = await getPost((await params).id);

  return (
    <PageContainer width="prose">
      <div className="mb-4">
        <ButtonLink href="/blog" variant="ghost" size="sm" className="-ml-3">
          ← All posts
        </ButtonLink>
      </div>
      <PostArticle
        title={post.title}
        author={post.author}
        date={post.publishedAt}
        tags={post.tags}
        images={post.images}
        body={post.body}
      />
      <PostInteractions
        postId={post.id}
        authorId={post.authorId}
        initialLikeCount={post.likeCount}
        initialComments={post.comments}
      />
    </PageContainer>
  );
}
