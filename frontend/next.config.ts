// Owner: Member 1. Changes go through the Team Leader.
import type { NextConfig } from 'next';
import { backendRewrites, resolveBackendUrl } from './lib/config/backend';

const nextConfig: NextConfig = {
  // The e2e build uses its own folder so it never overwrites the dev build (npm run e2e).
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  poweredByHeader: false,
  reactStrictMode: true,

  // One origin for the browser: the backend's httpOnly login cookies (ACC-19) and uploaded images (GEN-08)
  // work without CORS. BACKEND_URL stays on the server; the backend still checks every rule, role and owner.
  async rewrites() {
    return backendRewrites(resolveBackendUrl());
  },

  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
