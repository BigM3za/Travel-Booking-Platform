// Owner: Member 8. BLG-02, BLG-09: one published post in a list (title, author, date, excerpt, tags, counts).
// Server-compatible: plain links, no client JS.
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { LocalTime } from '@/components/ui/format';
import { authorHref, plural } from './blog-utils';
import { TagList } from './tag-list';
import type { PostSummary } from './types';

export function PostCard({ post, showAuthor = true }: { post: PostSummary; showAuthor?: boolean }) {
  const author = authorHref(post.author);
  return (
    <Card className="flex h-full flex-col gap-3 overflow-hidden p-0 sm:p-0">
      {post.coverImageUrl && (
        // Uploaded images are served on our own origin (/uploads); a lazy <img> is enough here.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.coverImageUrl} alt="" loading="lazy" className="h-44 w-full object-cover" />
      )}
      <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
        <h2 className="text-lg leading-snug font-semibold">
          <Link href={`/blog/${post.id}`} className="hover:text-primary hover:underline">
            {post.title}
          </Link>
        </h2>
        <p className="text-sm text-muted">
          {showAuthor && (
            <>
              By{' '}
              {author ? (
                <Link href={author} className="font-medium text-foreground hover:underline">
                  {post.author.name}
                </Link>
              ) : (
                <span className="font-medium">{post.author.name}</span>
              )}
              {' · '}
            </>
          )}
          <LocalTime value={post.publishedAt} style="date" timeZone="UTC" />
        </p>
        <p className="line-clamp-3 text-sm break-words">{post.excerpt}</p>
        <TagList tags={post.tags} className="mt-auto pt-1" />
        <p className="text-xs text-subtle">
          {plural(post.likeCount, 'like')} · {plural(post.commentCount, 'comment')}
        </p>
      </div>
    </Card>
  );
}
