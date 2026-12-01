// Owner: Member 8. BLG-02: a post's title, author, date, tags, images and body. Server-compatible; used by the
// public post page (/blog/[id]) and the author's preview in the editor (/blog/[id]/edit).
// The body is plain text (the backend stores it as such): React escapes it, line breaks are kept.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { LocalTime } from '@/components/ui/format';
import { authorHref } from './blog-utils';
import { TagList } from './tag-list';
import type { PostAuthor, PostImage } from './types';

export function PostArticle({
  title,
  author,
  date,
  tags,
  images,
  body,
  banner,
}: {
  title: string;
  author: PostAuthor;
  /** publishedAt, or createdAt for a draft. */
  date: string | null;
  tags: string[];
  images: PostImage[];
  body: string;
  /** e.g. a "Draft" or "Hidden by an admin" note above the title. */
  banner?: ReactNode;
}) {
  const href = authorHref(author);
  return (
    <article>
      {banner}
      <header className="mb-6 space-y-3">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight break-words sm:text-4xl">{title}</h1>
        <p className="text-muted">
          By{' '}
          {href ? (
            <Link href={href} className="font-medium text-foreground hover:underline">
              {author.name}
            </Link>
          ) : (
            <span className="font-medium text-foreground">{author.name}</span>
          )}
          {date && (
            <>
              {' · '}
              <LocalTime value={date} style="date" timeZone="UTC" />
            </>
          )}
        </p>
        <TagList tags={tags} />
      </header>

      {images.length > 0 && (
        <ul aria-label="Photos" className="mb-6 grid gap-3 sm:grid-cols-2">
          {images.map((image, index) => (
            <li key={image.id} className={images.length % 2 === 1 && index === 0 ? 'sm:col-span-2' : undefined}>
              {/* Uploaded images are served on our own origin (/uploads). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={image.url}
                alt={`Photo ${index + 1} of ${images.length} for “${title}”`}
                loading={index === 0 ? 'eager' : 'lazy'}
                className="max-h-[28rem] w-full rounded-lg object-cover"
              />
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-4 text-base leading-relaxed break-words">
        {body.split(/\n{2,}/).map((paragraph, index) => (
          <p key={index} className="whitespace-pre-line">
            {paragraph}
          </p>
        ))}
      </div>
    </article>
  );
}
