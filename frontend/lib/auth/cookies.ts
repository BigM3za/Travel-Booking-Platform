// Owner: Member 1. The NAMES of the backend's httpOnly login cookies (backend common/constants.ts, ACC-19).
// Frontend code only checks whether they are present (proxy.ts) and forwards them (serverFetch);
// it never reads, decodes, stores or logs their values.
export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';
export const AUTH_COOKIES = [ACCESS_TOKEN_COOKIE, REFRESH_TOKEN_COOKIE] as const;
