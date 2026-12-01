// Owner: Member 8. BLG-04, BLG-08, BLG-10: the author edits, publishes, unpublishes or deletes their own post
// and manages its photos. SSR + Client: the server reads the post with the author's cookies on every request
// (never cached), so drafts and posts hidden by an admin are shown to their author here (GEN-10, A-807); the
// editor, photo manager and delete dialog are client components. The backend still checks the owner (BLG-04).
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { isObjectId, isPubliclyVisible, myPostBadges } from '@/components/blog/blog-utils';
import { DeletePostButton } from '@/components/blog/delete-post-button';
import { PostArticle } from '@/components/blog/post-article';
import { PostEditor } from '@/components/blog/post-editor';
import { PostImagesManager } from '@/components/blog/post-images-manager';
import type { PostDetail } from '@/components/blog/types';
import { serverFetch } from '@/lib/api/server-fetch';
import { requireRole } from '@/lib/auth/current-user';
import { FORBIDDEN_PATH } from '@/lib/auth/routes';

export const metadata: Metadata = { title: 'Edit post', robots: { index: false } };

export default async function EditPostPage({ params }: PageProps<'/blog/[id]/edit'>) {
  const user = await requireRole('USER');
  const { id } = await params;
  if (!isObjectId(id)) notFound();
  const post = await serverFetch<PostDetail>(`/posts/${id}`, { notFoundOn404: true });
  // Someone else's published post: readable, but only its author may edit it (BLG-04, ACC-11).
  if (post.authorId !== user.id) redirect(FORBIDDEN_PATH);

  const visible = isPubliclyVisible(post);

  return (
    <PageContainer width="prose">
      <PageHeader
        title="Edit post"
        description={
          <span className="inline-flex flex-wrap gap-2 pt-1">
            {myPostBadges(post).map((badge) => (
              <Badge key={badge.label} tone={badge.tone}>
                {badge.label}
              </Badge>
            ))}
          </span>
        }
        actions={
          <>
            <ButtonLink href="/blog/mine" variant="secondary">
              My posts
            </ButtonLink>
            {visible && <ButtonLink href={`/blog/${post.id}`}>View post</ButtonLink>}
          </>
        }
      />

      {post.isHidden && (
        <Alert tone="danger" title="Hidden by an admin" className="mb-5">
          An admin hid this post after a report. Only you and admins can see it; it is not on the blog, in search or on your
          author page.
        </Alert>
      )}
      {post.status === 'DRAFT' && (
        <Alert tone="info" title="Draft" className="mb-5">
          Only you can see this post. Publish it when it is ready.
        </Alert>
      )}

      <div className="space-y-6">
        <Card>
          <PostEditor post={post} />
        </Card>

        <Card>
          <CardTitle className="mb-4">Photos</CardTitle>
          <PostImagesManager post={post} />
        </Card>

        <Card>
          <CardTitle className="mb-4">Preview</CardTitle>
          <PostArticle
            title={post.title}
            author={post.author}
            date={post.publishedAt ?? post.createdAt}
            tags={post.tags}
            images={post.images}
            body={post.body}
          />
        </Card>

        <Card className="border-danger/30">
          <CardTitle>Delete this post</CardTitle>
          <p className="mt-1 mb-4 text-sm text-muted">Its comments, likes and photos are deleted with it.</p>
          <DeletePostButton postId={post.id} authorId={post.authorId} title={post.title} />
        </Card>
      </div>
    </PageContainer>
  );
}
