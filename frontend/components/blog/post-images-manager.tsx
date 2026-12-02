'use client';
// Owner: Member 8. BLG-10, GEN-08: add and remove the photos of an existing post (author only; the backend
// checks the owner, the type, the 5 MB size and the 5-photo limit again).
import { useRouter } from 'next/navigation';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { ImageUpload } from '@/components/ui/image-upload';
import { apiClient } from '@/lib/api/api-client';
import { BLOG_LIMITS } from './blog-utils';
import { revalidateBlogPages } from './revalidate';
import type { Post } from './types';

export function PostImagesManager({ post }: { post: Pick<Post, 'id' | 'authorId' | 'images'> }) {
  const router = useRouter();
  const full = post.images.length >= BLOG_LIMITS.imagesMax;

  async function changed() {
    await revalidateBlogPages({ postId: post.id, authorId: post.authorId });
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {post.images.length === 0 ? (
        <p className="text-sm text-muted">No photos yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {post.images.map((image, index) => (
            <li key={image.id} className="space-y-1 rounded-md border border-border p-2">
              {/* Uploaded images are served on our own origin (/uploads). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.url} alt={`Photo ${index + 1}: ${image.originalName}`} className="h-28 w-full rounded object-cover" />
              <p className="truncate text-xs" title={image.originalName}>
                {image.originalName}
              </p>
              <ConfirmButton
                variant="ghost"
                size="sm"
                title="Remove this photo?"
                description="The photo is deleted from the post for good."
                confirmLabel="Remove photo"
                successMessage="Photo removed"
                onConfirm={async () => {
                  await apiClient.delete(`/posts/${post.id}/images/${image.id}`);
                  await changed();
                }}
              >
                Remove
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <ImageUpload<Post>
        endpoint={`/posts/${post.id}/images`}
        label="Add a photo"
        hint={`${post.images.length}/${BLOG_LIMITS.imagesMax} photos.`}
        buttonLabel="Upload photo"
        successMessage="Photo added"
        disabled={full}
        onUploaded={() => void changed()}
      />
      {full && <p className="text-sm text-muted">This post has the maximum of {BLOG_LIMITS.imagesMax} photos. Remove one to add another.</p>}
    </div>
  );
}
