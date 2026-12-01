'use client';
// Owner: Member 8. BLG-01, BLG-04, BLG-08, BLG-10: the post editor used by /blog/new and /blog/[id]/edit.
//
// - Title and body are required; tags are optional, typed comma-separated (at most 5, each at most 30
//   characters, stored lowercase without duplicates, BLG-08).
// - The buttons choose the status: "Save draft" (only the author sees it) or "Publish" (public). A published
//   post can be saved as it is or moved back to drafts (A-802).
// - New posts: photos chosen here are uploaded right after the post is created (images need the post's id,
//   A-800). Existing posts manage their photos with <PostImagesManager>.
// - Backend errors are shown next to their fields (GEN-02); the backend checks everything again (GEN-13).
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { FormError, FormField, errorAt, useApiForm } from '@/components/ui/form';
import { Input, Textarea } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { errorMessage } from '@/lib/api/errors';
import { BLOG_LIMITS, parseTags, postPayload, tagsProblem } from './blog-utils';
import { PendingImagesPicker } from './pending-images-picker';
import { revalidateBlogPages } from './revalidate';
import type { Post, PostStatus } from './types';

const schema = z.object({
  title: z.string().trim().min(1, 'Give your post a title').max(BLOG_LIMITS.titleMax, `At most ${BLOG_LIMITS.titleMax} characters`),
  body: z.string().trim().min(1, 'Write your story').max(BLOG_LIMITS.bodyMax, `At most ${BLOG_LIMITS.bodyMax} characters`),
  tags: z.string().superRefine((text, ctx) => {
    const problem = tagsProblem(parseTags(text));
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  }),
  /** Set by the button that was pressed: Save draft / Publish / Move to drafts / Save changes. */
  status: z.enum(['DRAFT', 'PUBLISHED']),
});

/** The backend names each bad tag `tags.0`, `tags.1`...: show them all under the one tags field. */
const TAG_FIELDS = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`tags.${i}`, 'tags' as const]));

export function PostEditor({ post }: { post?: Post }) {
  const router = useRouter();
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);

  const form = useApiForm({
    schema,
    defaultValues: { title: post?.title ?? '', body: post?.body ?? '', tags: post?.tags.join(', ') ?? '', status: post?.status ?? 'DRAFT' },
    fieldMap: TAG_FIELDS,
    onSubmit: async (values) => {
      const body = postPayload(values, values.status);
      if (post) await saveExisting(post, body);
      else await createNew(body);
    },
  });

  async function createNew(body: ReturnType<typeof postPayload>) {
    const created = await apiClient.post<Post>('/posts', { body });
    // BLG-10: photos need the post's id, so they go up after the post exists.
    const failed: string[] = [];
    for (const file of files) {
      try {
        await apiClient.upload<Post>(`/posts/${created.id}/images`, file);
      } catch (error) {
        failed.push(`${file.name}: ${errorMessage(error)}`);
      }
    }
    await revalidateBlogPages({ postId: created.id, authorId: created.authorId });
    if (failed.length > 0) {
      toast.error(`The post was saved, but ${failed.length} photo${failed.length === 1 ? '' : 's'} could not be added. ${failed.join(' ')}`);
      router.push(`/blog/${created.id}/edit`);
      return;
    }
    if (created.status === 'PUBLISHED') {
      toast.success('Your post is published');
      router.push(`/blog/${created.id}`);
    } else {
      toast.success('Draft saved. Only you can see it.');
      router.push(`/blog/${created.id}/edit`);
    }
  }

  async function saveExisting(current: Post, body: ReturnType<typeof postPayload>) {
    const saved = await apiClient.patch<Post>(`/posts/${current.id}`, { body });
    await revalidateBlogPages({ postId: saved.id, authorId: saved.authorId });
    const message =
      current.status !== saved.status
        ? saved.status === 'PUBLISHED'
          ? 'Your post is published'
          : 'Moved back to drafts. Only you can see it now.'
        : 'Changes saved';
    toast.success(message);
    form.reset({ title: saved.title, body: saved.body, tags: saved.tags.join(', '), status: saved.status });
    router.refresh();
  }

  const { errors, isSubmitting } = form.formState;
  const tagPreview = parseTags(form.watch('tags'));
  const bodyLength = form.watch('body').length;
  const published = post?.status === 'PUBLISHED';

  /** Each button saves with its own status (the form's Enter key keeps the current one). */
  function submitAs(status: PostStatus) {
    return () => {
      form.setValue('status', status);
      void form.submit();
    };
  }

  return (
    <form onSubmit={form.submit} noValidate className="space-y-5">
      <FormError form={form} />
      <FormField label="Title" error={errorAt(errors, 'title')} required>
        <Input {...form.register('title')} maxLength={BLOG_LIMITS.titleMax} />
      </FormField>
      <FormField label="Your story" error={errorAt(errors, 'body')} hint={`${bodyLength}/${BLOG_LIMITS.bodyMax} characters. Leave an empty line between paragraphs.`} required>
        <Textarea {...form.register('body')} rows={14} maxLength={BLOG_LIMITS.bodyMax} />
      </FormField>
      <FormField
        label="Tags"
        error={errorAt(errors, 'tags')}
        hint={
          tagPreview.length > 0
            ? `Saved as: ${tagPreview.map((t) => `#${t}`).join(' ')} (${tagPreview.length}/${BLOG_LIMITS.tagsMax})`
            : `Optional. Up to ${BLOG_LIMITS.tagsMax} tags, separated by commas, e.g. egypt, luxor, history.`
        }
      >
        <Input {...form.register('tags')} placeholder="egypt, luxor, history" autoCapitalize="none" />
      </FormField>

      {!post && <PendingImagesPicker files={files} onChange={setFiles} disabled={isSubmitting} />}

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
        {published ? (
          <>
            <Button variant="secondary" onClick={submitAs('DRAFT')} disabled={isSubmitting}>
              Move to drafts
            </Button>
            <Button onClick={submitAs('PUBLISHED')} loading={isSubmitting}>
              Save changes
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={submitAs('DRAFT')} disabled={isSubmitting}>
              Save draft
            </Button>
            <Button onClick={submitAs('PUBLISHED')} loading={isSubmitting}>
              Publish
            </Button>
          </>
        )}
      </div>
    </form>
  );
}
