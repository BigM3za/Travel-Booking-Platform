// GEN-09, GEN-10 (Member 8): /admin/reports URL state, row actions and messages.
import { expect, test } from '@playwright/test';
import {
  contentHref,
  contentPath,
  moderationMessage,
  readReportListState,
  reportListHref,
  reportRowActions,
} from '../../components/moderation/moderation-utils';

test.describe('report list URL state', () => {
  test('defaults to open reports of every type, page 1', () => {
    expect(readReportListState({})).toEqual({ status: 'OPEN', targetType: undefined, page: 1 });
  });

  test('reads status, type and page case-insensitively and ignores unknown values', () => {
    expect(readReportListState({ status: 'content_hidden', type: 'comment', page: '2' })).toEqual({
      status: 'CONTENT_HIDDEN',
      targetType: 'COMMENT',
      page: 2,
    });
    expect(readReportListState({ status: 'nope', type: 'hotel' })).toEqual({ status: 'OPEN', targetType: undefined, page: 1 });
  });

  test('links leave the defaults out', () => {
    expect(reportListHref({ status: 'OPEN' })).toBe('/admin/reports');
    expect(reportListHref({ status: 'DISMISSED', targetType: 'POST' })).toBe('/admin/reports?status=dismissed&type=post');
  });
});

test('content links and admin content paths', () => {
  expect(contentHref('POST', 'a1')).toBe('/blog/a1');
  expect(contentHref('ITINERARY', 'b2')).toBe('/explore/b2');
  expect(contentHref('COMMENT', 'c3')).toBeNull();
  expect(contentHref('REVIEW', 'd4')).toBeNull();
  expect(contentPath('REVIEW', 'd4')).toBe('/admin/content/review/d4');
});

test.describe('row actions (GEN-10)', () => {
  test('open reports are resolved: dismiss, hide or delete', () => {
    expect(reportRowActions({ status: 'OPEN', contentPreview: 'spam' })).toEqual({ resolve: true, hide: false, unhide: false, remove: false });
  });

  test('hidden content can be unhidden or deleted', () => {
    expect(reportRowActions({ status: 'CONTENT_HIDDEN', contentPreview: 'spam' })).toEqual({ resolve: false, hide: false, unhide: true, remove: true });
  });

  test('dismissed reports can still hide or delete the content', () => {
    expect(reportRowActions({ status: 'DISMISSED', contentPreview: 'ok' })).toEqual({ resolve: false, hide: true, unhide: false, remove: true });
  });

  test('deleted or missing content offers nothing more', () => {
    expect(reportRowActions({ status: 'CONTENT_DELETED', contentPreview: null })).toEqual({ resolve: false, hide: false, unhide: false, remove: false });
    expect(reportRowActions({ status: 'DISMISSED', contentPreview: null })).toEqual({ resolve: false, hide: false, unhide: false, remove: false });
  });
});

test('moderation messages say when nothing changed', () => {
  const base = { targetType: 'POST' as const, targetId: 'a1', reportsClosed: 1 };
  expect(moderationMessage({ ...base, action: 'CONTENT_HIDDEN', changed: true })).toBe('The post is now hidden from the public.');
  expect(moderationMessage({ ...base, action: 'CONTENT_HIDDEN', changed: false })).toBe('The post was already hidden.');
  expect(moderationMessage({ ...base, action: 'CONTENT_UNHIDDEN', changed: true })).toBe('The post is visible again.');
  expect(moderationMessage({ ...base, action: 'CONTENT_DELETED', changed: true, reportsClosed: 3 })).toBe(
    'The post was deleted. 3 open reports were closed.',
  );
  expect(moderationMessage({ ...base, action: 'REPORT_DISMISSED', changed: false })).toContain('dismissed');
});
