// Owner: Member 1. Shared API types used by more than one member. They mirror the backend DTOs (Swagger:
// /api/docs). Ids are always `id` on the frontend: the API helpers turn every `_id` into `id` (see normalize.ts).
// Module-specific types (flights, hotels, posts...) live in each member's own components/<module>/ folder.

export const ROLES = ['USER', 'ADMIN', 'AIRLINE_MODERATOR', 'HOTEL_MODERATOR'] as const;
/** ACC-04, ACC-13, ACC-18. */
export type Role = (typeof ROLES)[number];

/** ACC-12, ACC-15, ACC-16. */
export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export type ProviderType = 'AIRLINE' | 'HOTEL';

/** GET /api/auth/me, POST /api/auth/login and POST /api/auth/refresh (backend AccountDto). */
export interface Account {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: AccountStatus;
  phone?: string;
  preferredCurrency: string;
  /** ACC-07a, ACC-08: after an admin reset, every route except /auth/me and change-password answers 403. */
  mustChangePassword: boolean;
  /** Moderators only: the ONE airline or hotel they manage (ACC-13). */
  moderatorAssignment?: { providerType: ProviderType; providerId: string };
  createdAt: string;
}

/** GEN-05: every list endpoint answers with this envelope (page size 10 by default, at most 50). */
export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** The shared list query: page (from 1), limit (1-50) and sort (`field` or `-field`, per endpoint allow-list). */
export interface ListQuery {
  page?: number;
  limit?: number;
  sort?: string;
}

/** GEN-01: GET /api/notifications items. */
export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: { resourceType: string; resourceId: string };
  /** null while unread. */
  readAt: string | null;
  createdAt: string;
}

/** GET /api/notifications: the list envelope plus the user's total unread count (GEN-01). */
export interface NotificationPage extends Paginated<Notification> {
  unreadCount: number;
}

/** The backend's single error shape (common/errors.ts, GEN-02, GEN-13). */
export interface ApiErrorBody {
  statusCode: number;
  error: string;
  /** Stable UPPER_SNAKE_CASE code: branch on this, never on the message. */
  code: string;
  message: string;
  /** Field-level validation errors; `field` is a dotted path such as `passengers.0.fullName`. */
  details?: { field: string; messages: string[] }[];
  path: string;
  timestamp: string;
}

// Reference data (GEN-12, FLT-02): seeded with the official identifiers, read-only. The pickers in
// components/ui/pickers.tsx load them; ids are the original codes (country "EG", airport "CAI").

/** GET /api/countries. */
export interface Country {
  id: string;
  /** ISO code, e.g. "EG". */
  code: string;
  name: string;
  /** The country's currency code, e.g. "EGP". */
  currency: string;
}

/** GET /api/cities?countryCode=. */
export interface City {
  id: string;
  cityId: string;
  name: string;
  countryCode: string;
  /** IANA zone, e.g. "Africa/Cairo". */
  timezone: string;
}

/** GET /api/airports?countryCode=&cityId= (FLT-02). */
export interface Airport {
  id: string;
  /** e.g. "CAI": the value flight search and flight creation use. */
  iataCode: string;
  name: string;
  cityId: string;
  countryCode: string;
  /** IANA zone used for every local flight time (GEN-06). */
  timezone: string;
}

/** GET /api/currencies (ACC-09, ITN-14). */
export interface Currency {
  id: string;
  /** ISO 4217 code, e.g. "USD". */
  code: string;
  countryCodes: string[];
}
