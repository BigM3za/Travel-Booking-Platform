// Owner: Member 1 (shared). Limits from the Excel; change them only if the Excel changes.

/** PAY-04, A-67 (replaces A-06): the single platform currency for prices, payments and refunds. */
export const PLATFORM_CURRENCY = 'EGP';

/** GEN-12, A-07: the supported currencies (the distinct Countries.currency values). */
export const SUPPORTED_CURRENCIES = ['AED', 'EGP', 'EUR', 'GBP', 'JPY', 'SAR', 'USD'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

/** ACC-19: httpOnly cookie names (Member 2 sets them; Swagger's cookie auth uses the access one). */
export const ACCESS_TOKEN_COOKIE = 'access_token';
export const REFRESH_TOKEN_COOKIE = 'refresh_token';

/** FLT-22, HTL-18: how long a PENDING_PAYMENT booking holds its inventory. */
export const HOLD_MINUTES = 10;

/** GEN-05, A-14: default and maximum page size for every list. */
export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 50;

/** GEN-08, A-13: image rules. */
export const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'] as const;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_ENTITY = 5; // post, activity or hotel
export const MAX_AIRLINE_LOGOS = 1;

/** Field limits from the Excel. */
export const LIMITS = {
  passwordMinLength: 8, // ACC-01
  failedLoginsBeforeLock: 5, // ACC-05
  lockMinutes: 15, // ACC-05
  sessionIdleMinutes: 30, // ACC-06
  itineraryTitleMax: 100, // ITN-01
  itineraryMaxDays: 60, // ITN-05
  reviewTextMax: 1000, // HTL-23
  commentMax: 500, // BLG-05
  postTagsMax: 5, // BLG-08
  tagLengthMax: 30, // BLG-08
  infantFarePercent: 10, // FLT-12
} as const;
