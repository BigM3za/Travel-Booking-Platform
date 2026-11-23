// Owner: Member 1. Where the NestJS backend is, for SERVER code only (next.config.ts and serverFetch).
// Client components never use this: they call /api on the frontend's own origin.

export const DEFAULT_BACKEND_URL = 'http://localhost:3000';

/** BACKEND_URL without a trailing slash, or the local default. */
export function resolveBackendUrl(value: string | undefined = process.env.BACKEND_URL): string {
  const url = value?.trim() ? value.trim() : DEFAULT_BACKEND_URL;
  return url.replace(/\/+$/, '');
}

/** The rewrites that give the browser one origin: /api and /uploads go to the backend (GEN-14, ACC-19). */
export function backendRewrites(backendUrl: string) {
  return [
    { source: '/api/:path*', destination: `${backendUrl}/api/:path*` },
    { source: '/uploads/:path*', destination: `${backendUrl}/uploads/:path*` },
  ];
}
