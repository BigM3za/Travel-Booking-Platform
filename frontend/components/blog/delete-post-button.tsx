'use client';
// Owner: Member 8. BLG-04, GEN-03: the author deletes their post after confirming. Its comments, likes and
// photos go with it (backend, one transaction).
import { useRouter } from 'next/navigation';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { apiClient } from '@/lib/api/api-client';
import { revalidateBlogPages } from './revalidate';

export function DeletePostButton({
  postId,
  authorId,
  title,
  size = 'md',
}: {
  postId: string;
  authorId: string;
  title: string;
  size?: 'sm' | 'md';
}) {
  const router = useRouter();
  return (
    <ConfirmButton
      size={size}
      title="Delete this post?"
      description={`“${title}” is deleted for good, with its comments, likes and photos. This can't be undone.`}
      confirmLabel="Delete post"
      successMessage="Post deleted"
      onConfirm={async () => {
        await apiClient.delete(`/posts/${postId}`);
        await revalidateBlogPages({ postId, authorId });
        router.push('/blog/mine');
        router.refresh();
      }}
    >
      Delete post
    </ConfirmButton>
  );
}
