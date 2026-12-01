// Owner: Member 8. BLG-09: the blog search form. A plain GET form to /blog, so the search lives in the URL
// (?q=&tag=), the results are server-rendered and shareable, and it works without JavaScript.
// The keyword is matched in the title, the tags and the author's name (A-804).
import { buttonClasses } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { BLOG_LIMITS } from './blog-utils';

export function BlogSearchForm({ q, tag }: { q?: string; tag?: string }) {
  return (
    <form action="/blog" method="get" role="search" aria-label="Search the blog" className="mb-6 grid gap-3 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
      <div className="space-y-1.5">
        <label htmlFor="blog-q" className="block text-sm font-medium">
          Keyword
        </label>
        <Input
          id="blog-q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={BLOG_LIMITS.keywordMax}
          placeholder="Title, tag or author name"
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="blog-tag" className="block text-sm font-medium">
          Tag
        </label>
        <Input id="blog-tag" name="tag" defaultValue={tag} maxLength={BLOG_LIMITS.tagLengthMax} placeholder="e.g. egypt" />
      </div>
      <button type="submit" className={buttonClasses()}>
        Search
      </button>
    </form>
  );
}
