// Owner: Member 8. BLG-08: a post's tags, each a link to its tag page. Server-compatible.
import Link from 'next/link';
import { cx } from '@/components/ui/cx';
import { tagHref } from './blog-utils';

export function TagList({ tags, className }: { tags: string[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul aria-label="Tags" className={cx('flex flex-wrap gap-1.5', className)}>
      {tags.map((tag) => (
        <li key={tag}>
          <Link
            href={tagHref(tag)}
            className="inline-flex min-h-7 items-center rounded-full bg-primary-soft px-2.5 text-xs font-medium text-primary hover:underline"
          >
            #{tag}
          </Link>
        </li>
      ))}
    </ul>
  );
}
