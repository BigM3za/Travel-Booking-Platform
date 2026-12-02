'use client';
// Owner: Member 8. The client parts of the ISR post page /blog/[id]: likes (BLG-06), comments (BLG-05, BLG-07)
// and reports (GEN-09).
//
// The page itself is cached for everyone (ISR, no cookies), so it can't know who is looking. Once the browser
// knows (AuthProvider), this component reloads the post WITH the user's cookies (GET /api/posts/:id): that gives
// `likedByMe`, the current counts, and the comments the viewer may see (their own hidden comments too,
// GEN-10). Until then it shows the cached comments. The backend checks every action again (GEN-13).
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { ReportButton } from '@/components/moderation/report-button';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { FormError, FormField, SubmitButton, errorAt, useApiForm } from '@/components/ui/form';
import { LocalTime } from '@/components/ui/format';
import { Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage, isApiError } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/auth-provider';
import { loginUrl } from '@/lib/auth/routes';
import { BLOG_LIMITS, authorHref, plural } from './blog-utils';
import type { CommentResult, LikeStatus, PostComment, PostDetail } from './types';

const commentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Write something first')
    .max(BLOG_LIMITS.commentMax, `Comments can be at most ${BLOG_LIMITS.commentMax} characters`),
});

function goToLogin() {
  window.location.assign(loginUrl(`${window.location.pathname}${window.location.search}`));
}

export function PostInteractions({
  postId,
  authorId,
  initialLikeCount,
  initialComments,
}: {
  postId: string;
  authorId: string;
  initialLikeCount: number;
  initialComments: PostComment[];
}) {
  const { status, user } = useAuth();
  const toast = useToast();
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [liked, setLiked] = useState(false);
  const [liking, setLiking] = useState(false);
  const [comments, setComments] = useState(initialComments);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isTraveller = status === 'authenticated' && user?.role === 'USER';
  const isAuthor = status === 'authenticated' && user?.id === authorId;

  // Fresh, per-viewer state once we know who is looking (the cached page is the same for everyone).
  const load = useCallback(async () => {
    try {
      const post = await apiClient.get<PostDetail>(`/posts/${postId}`);
      setLikeCount(post.likeCount);
      setLiked(post.likedByMe);
      setComments(post.comments);
      setLoadError(null);
    } catch (error) {
      // 404: the post was hidden, unpublished or deleted since the page was cached.
      setLoadError(isApiError(error) && error.isNotFound ? 'This post is no longer available.' : errorMessage(error));
    }
  }, [postId]);

  useEffect(() => {
    if (status === 'loading') return;
    // Fetching on mount is the point: this per-viewer data can't be in the cached page.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [status, user?.id, load]);

  async function toggleLike() {
    if (status !== 'authenticated') return goToLogin();
    setLiking(true);
    try {
      const result = liked
        ? await apiClient.delete<LikeStatus>(`/posts/${postId}/like`)
        : await apiClient.post<LikeStatus>(`/posts/${postId}/like`);
      setLiked(result.liked);
      setLikeCount(result.likeCount);
    } catch (error) {
      // Another tab already changed it: resync with the backend instead of guessing.
      if (isApiError(error) && (error.code === 'ALREADY_LIKED' || error.code === 'LIKE_NOT_FOUND')) await load();
      else toast.error(errorMessage(error));
    } finally {
      setLiking(false);
    }
  }

  return (
    <div className="mt-8 space-y-8">
      <div className="flex flex-wrap items-center gap-3 border-y border-border py-3">
        {status !== 'authenticated' || isTraveller ? (
          <Button
            variant={liked ? 'primary' : 'secondary'}
            size="sm"
            onClick={toggleLike}
            loading={liking}
            aria-pressed={liked}
            disabled={status === 'loading'}
          >
            <span aria-hidden="true">{liked ? '♥' : '♡'}</span>
            {liked ? 'Liked' : 'Like'}
          </Button>
        ) : null}
        <span className="text-sm text-muted" aria-live="polite">
          {plural(likeCount, 'like')}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {isAuthor && (
            <ButtonLink href={`/blog/${postId}/edit`} variant="secondary" size="sm">
              Edit post
            </ButtonLink>
          )}
          <ReportButton targetType="POST" targetId={postId} ownerId={authorId} label="Report post" />
        </div>
      </div>

      <section aria-labelledby="comments-heading" className="space-y-4">
        <h2 id="comments-heading" className="text-lg font-semibold">
          Comments ({comments.length})
        </h2>
        {loadError && <p className="text-sm text-danger" role="alert">{loadError}</p>}

        {comments.length === 0 ? (
          <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-center text-sm text-muted">
            No comments yet.{isTraveller ? ' Start the conversation below.' : ''}
          </p>
        ) : (
          <ol className="space-y-3">
            {comments.map((comment) => (
              <li key={comment.id}>
                <CommentItem
                  comment={comment}
                  mine={status === 'authenticated' && comment.author.id !== null && comment.author.id === user?.id}
                  onChanged={(updated) => setComments((list) => list.map((c) => (c.id === updated.id ? updated : c)))}
                  onDeleted={() => setComments((list) => list.filter((c) => c.id !== comment.id))}
                />
              </li>
            ))}
          </ol>
        )}

        {status === 'loading' ? null : isTraveller ? (
          <NewCommentForm postId={postId} onCreated={(comment) => setComments((list) => [...list, comment])} />
        ) : status === 'guest' ? (
          <p className="text-sm text-muted">
            <button type="button" onClick={goToLogin} className="font-medium text-primary hover:underline">
              Log in
            </button>{' '}
            to like, comment or report.
          </p>
        ) : (
          <p className="text-sm text-muted">Only travellers can like and comment on posts.</p>
        )}
      </section>
    </div>
  );
}

function NewCommentForm({ postId, onCreated }: { postId: string; onCreated: (comment: PostComment) => void }) {
  const toast = useToast();
  const form = useApiForm({
    schema: commentSchema,
    defaultValues: { body: '' },
    onSubmit: async ({ body }) => {
      const comment = await apiClient.post<CommentResult>(`/posts/${postId}/comments`, { body: { body } });
      onCreated(comment);
      form.reset({ body: '' });
      toast.success('Comment posted');
    },
  });
  const length = form.watch('body').length;
  return (
    <form onSubmit={form.submit} noValidate className="space-y-3">
      <FormError form={form} />
      <FormField
        label="Add a comment"
        error={errorAt(form.formState.errors, 'body')}
        hint={`${length}/${BLOG_LIMITS.commentMax} characters`}
      >
        <Textarea {...form.register('body')} rows={3} maxLength={BLOG_LIMITS.commentMax} />
      </FormField>
      <SubmitButton form={form}>Post comment</SubmitButton>
    </form>
  );
}

function CommentItem({
  comment,
  mine,
  onChanged,
  onDeleted,
}: {
  comment: PostComment;
  mine: boolean;
  onChanged: (comment: PostComment) => void;
  onDeleted: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const author = authorHref(comment.author);
  const edited = new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;

  return (
    <article className="rounded-md border border-border bg-surface p-3 sm:p-4" aria-label={`Comment by ${comment.author.name}`}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {author ? (
          <Link href={author} className="font-medium hover:underline">
            {comment.author.name}
          </Link>
        ) : (
          <span className="font-medium">{comment.author.name}</span>
        )}
        <span className="text-subtle">
          <LocalTime value={comment.createdAt} timeZone="UTC" showZone={false} />
          {edited && ' · edited'}
        </span>
        {comment.isHidden && <Badge tone="danger">Hidden by an admin</Badge>}
      </header>

      {editing ? (
        <EditCommentForm
          comment={comment}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            onChanged(updated);
            setEditing(false);
          }}
        />
      ) : (
        <p className="mt-2 text-sm break-words whitespace-pre-line">{comment.body}</p>
      )}

      {!editing && (
        <div className="mt-2 flex flex-wrap gap-2">
          {mine ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
                Edit
              </Button>
              <ConfirmButton
                variant="ghost"
                size="sm"
                title="Delete this comment?"
                description="It is removed from the post for good."
                confirmLabel="Delete comment"
                successMessage="Comment deleted"
                onConfirm={async () => {
                  await apiClient.delete(`/comments/${comment.id}`);
                  onDeleted();
                }}
              >
                Delete
              </ConfirmButton>
            </>
          ) : (
            <ReportButton targetType="COMMENT" targetId={comment.id} ownerId={comment.author.id} />
          )}
        </div>
      )}
    </article>
  );
}

function EditCommentForm({
  comment,
  onCancel,
  onSaved,
}: {
  comment: PostComment;
  onCancel: () => void;
  onSaved: (comment: PostComment) => void;
}) {
  const toast = useToast();
  const form = useApiForm({
    schema: commentSchema,
    defaultValues: { body: comment.body },
    onSubmit: async ({ body }) => {
      const updated = await apiClient.patch<CommentResult>(`/comments/${comment.id}`, { body: { body } });
      onSaved(updated);
      toast.success('Comment updated');
    },
  });
  return (
    <form onSubmit={form.submit} noValidate className="mt-2 space-y-2">
      <FormError form={form} />
      <FormField label="Edit your comment" error={errorAt(form.formState.errors, 'body')}>
        <Textarea {...form.register('body')} rows={3} maxLength={BLOG_LIMITS.commentMax} autoFocus />
      </FormField>
      <div className="flex gap-2">
        <SubmitButton form={form} size="sm">
          Save
        </SubmitButton>
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={form.formState.isSubmitting}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
