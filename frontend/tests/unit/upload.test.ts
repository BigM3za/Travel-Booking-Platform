// GEN-08: the browser-side image check mirrors the backend rule (JPG or PNG, at most 5 MB).
import { expect, test } from '@playwright/test';
import { MAX_IMAGE_BYTES, formatBytes, validateImageFile } from '../../lib/upload/image';

test('accepts JPG and PNG up to 5 MB', () => {
  expect(validateImageFile({ name: 'a.jpg', size: 1000, type: 'image/jpeg' })).toBeNull();
  expect(validateImageFile({ name: 'a.png', size: MAX_IMAGE_BYTES, type: 'image/png' })).toBeNull();
  // No type reported: the extension decides.
  expect(validateImageFile({ name: 'photo.JPEG', size: 1000, type: '' })).toBeNull();
});

test('refuses other types, empty files and files over 5 MB', () => {
  expect(validateImageFile({ name: 'a.gif', size: 1000, type: 'image/gif' })).toMatch(/Only JPG or PNG/);
  expect(validateImageFile({ name: 'a.webp', size: 1000, type: 'image/webp' })).toMatch(/Only JPG or PNG/);
  // A renamed file: the browser's type wins over the extension.
  expect(validateImageFile({ name: 'a.png', size: 1000, type: 'application/pdf' })).toMatch(/Only JPG or PNG/);
  expect(validateImageFile({ name: 'notes.txt', size: 1000, type: '' })).toMatch(/Only JPG or PNG/);
  expect(validateImageFile({ name: 'a.png', size: 0, type: 'image/png' })).toMatch(/empty/);
  expect(validateImageFile({ name: 'a.png', size: MAX_IMAGE_BYTES + 1, type: 'image/png' })).toMatch(/at most 5 MB/);
});

test('formats sizes', () => {
  expect(formatBytes(500)).toBe('500 B');
  expect(formatBytes(1536)).toBe('1.5 KB');
  expect(formatBytes(MAX_IMAGE_BYTES)).toBe('5 MB');
  expect(formatBytes(7.25 * 1024 * 1024)).toBe('7.3 MB');
});
