// GEN-14: the browser sees one origin; /api and /uploads are forwarded to the backend.
import { expect, test } from '@playwright/test';
import { backendRewrites, DEFAULT_BACKEND_URL, resolveBackendUrl } from '../../lib/config/backend';

test('defaults to the backend on port 3000', () => {
  expect(resolveBackendUrl(undefined)).toBe(DEFAULT_BACKEND_URL);
  expect(resolveBackendUrl('  ')).toBe(DEFAULT_BACKEND_URL);
});

test('drops trailing slashes from BACKEND_URL', () => {
  expect(resolveBackendUrl('http://127.0.0.1:3100//')).toBe('http://127.0.0.1:3100');
});

test('forwards /api and /uploads, and nothing else', () => {
  expect(backendRewrites('http://localhost:3000')).toEqual([
    { source: '/api/:path*', destination: 'http://localhost:3000/api/:path*' },
    { source: '/uploads/:path*', destination: 'http://localhost:3000/uploads/:path*' },
  ]);
});
