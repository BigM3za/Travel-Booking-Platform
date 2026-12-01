// BLG-01 to BLG-04, BLG-08, BLG-09, GEN-10 (Member 8): the blog pages' pure helpers.
import { expect, test } from '@playwright/test';
import {
  BLOG_LIMITS,
  authorHref,
  isObjectId,
  isPubliclyVisible,
  metaDescription,
  myPostBadges,
  myPostsStatus,
  myPostsTabHref,
  parseTags,
  plural,
  postPayload,
  readBlogListState,
  readMyPostsTab,
  tagHref,
  tagsProblem,
} from '../../components/blog/blog-utils';

test.describe('parseTags (BLG-08)', () => {
  test('splits on commas, trims, lowercases and drops empties and duplicates', () => {
    expect(parseTags(' Egypt, luxor ,EGYPT,, history ')).toEqual(['egypt', 'luxor', 'history']);
  });

  test('gives no tags for an empty or blank field', () => {
    expect(parseTags('')).toEqual([]);
    expect(parseTags(' , ,')).toEqual([]);
  });
});

test.describe('tagsProblem (BLG-08 limits)', () => {
  test('accepts up to 5 tags of up to 30 characters', () => {
    expect(tagsProblem(['a', 'b', 'c', 'd', 'e'])).toBeNull();
    expect(tagsProblem(['x'.repeat(BLOG_LIMITS.tagLengthMax)])).toBeNull();
  });

  test('refuses a sixth tag', () => {
    expect(tagsProblem(['a', 'b', 'c', 'd', 'e', 'f'])).toContain('at most 5 tags');
  });

  test('refuses a tag longer than 30 characters', () => {
    expect(tagsProblem(['x'.repeat(31)])).toContain('at most 30 characters');
  });
});

test.describe('blog list URL state (BLG-02, BLG-09)', () => {
  test('reads keyword, tag and page, trimmed, tag lowercase', () => {
    expect(readBlogListState({ q: '  luxor ', tag: ' Egypt ', page: '3' })).toEqual({ q: 'luxor', tag: 'egypt', page: 3 });
  });

  test('ignores blanks and bad page numbers', () => {
    expect(readBlogListState({ q: '   ', tag: '', page: '-2' })).toEqual({ q: undefined, tag: undefined, page: 1 });
    expect(readBlogListState({ page: 'abc' }).page).toBe(1);
  });

  test('cuts a keyword to the backend limit of 100 characters', () => {
    expect(readBlogListState({ q: 'k'.repeat(150) }).q).toHaveLength(BLOG_LIMITS.keywordMax);
  });
});

test.describe('links', () => {
  test('tag pages are encoded', () => {
    expect(tagHref('road trip')).toBe('/blog/tags/road%20trip');
  });

  test('deleted authors have no page (A-50)', () => {
    expect(authorHref({ id: '6720f1c2a1b2c3d4e5f60789' })).toBe('/authors/6720f1c2a1b2c3d4e5f60789');
    expect(authorHref({ id: null })).toBeNull();
  });

  test('only 24-hex ids are post ids', () => {
    expect(isObjectId('6720f1c2a1b2c3d4e5f60789')).toBe(true);
    expect(isObjectId('not-an-id')).toBe(false);
    expect(isObjectId(undefined)).toBe(false);
  });
});

test.describe('my posts (BLG-03, GEN-10)', () => {
  test('tabs map to the backend status filter and URL', () => {
    expect(readMyPostsTab('drafts')).toBe('drafts');
    expect(readMyPostsTab('anything')).toBe('all');
    expect(myPostsStatus('drafts')).toBe('DRAFT');
    expect(myPostsStatus('published')).toBe('PUBLISHED');
    expect(myPostsStatus('all')).toBeUndefined();
    expect(myPostsTabHref('all')).toBe('/blog/mine');
    expect(myPostsTabHref('published')).toBe('/blog/mine?status=published');
  });

  test('drafts and hidden posts are not public, and the author is told why', () => {
    expect(isPubliclyVisible({ status: 'PUBLISHED', isHidden: false })).toBe(true);
    expect(isPubliclyVisible({ status: 'DRAFT', isHidden: false })).toBe(false);
    expect(isPubliclyVisible({ status: 'PUBLISHED', isHidden: true })).toBe(false);
    expect(myPostBadges({ status: 'PUBLISHED', isHidden: true }).map((b) => b.label)).toEqual(['Published', 'Hidden by an admin']);
    expect(myPostBadges({ status: 'DRAFT', isHidden: false }).map((b) => b.label)).toEqual(['Draft']);
  });
});

test('postPayload sends trimmed text, parsed tags and the chosen status (BLG-01, BLG-04)', () => {
  expect(postPayload({ title: '  Luxor ', body: ' Story ', tags: 'Egypt, egypt, Nile' }, 'PUBLISHED')).toEqual({
    title: 'Luxor',
    body: 'Story',
    tags: ['egypt', 'nile'],
    status: 'PUBLISHED',
  });
});

test('metaDescription flattens whitespace and shortens long text', () => {
  expect(metaDescription('Line one\n\nline   two')).toBe('Line one line two');
  const long = metaDescription('word '.repeat(100), 40);
  expect(long.length).toBeLessThanOrEqual(40);
  expect(long.endsWith('…')).toBe(true);
});

test('plural', () => {
  expect(plural(1, 'like')).toBe('1 like');
  expect(plural(0, 'comment')).toBe('0 comments');
});
