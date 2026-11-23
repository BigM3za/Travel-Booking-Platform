// Owner: Member 1. One error type for every API call (serverFetch, publicFetch, apiClient), built from the
// backend's error envelope (GEN-02, GEN-16). Forms show `fieldErrors` next to their fields (components/ui
// form helpers); pages show `message`. Branch on `code`, never on the message text.
import type { ApiErrorBody } from './types';

/** Used when the request never got an answer (backend down, network error). */
export const NETWORK_ERROR = 'NETWORK_ERROR';
/** Used when the answer was not the backend's JSON error envelope. */
export const UNEXPECTED_RESPONSE = 'UNEXPECTED_RESPONSE';

export class ApiError extends Error {
  readonly name = 'ApiError';

  constructor(
    /** HTTP status; 0 when there was no answer at all. */
    readonly status: number,
    /** The backend's stable code, e.g. VALIDATION_FAILED, SESSION_EXPIRED, NOT_FOUND. */
    readonly code: string,
    message: string,
    /** Field path (dotted, e.g. `passengers.0.fullName`) -> its messages. Empty when not a field error. */
    readonly fieldErrors: Record<string, string[]> = {},
  ) {
    super(message);
  }

  /** The first message for a field, if any. */
  fieldError(field: string): string | undefined {
    return this.fieldErrors[field]?.[0];
  }

  get isUnauthorized() {
    return this.status === 401;
  }
  get isForbidden() {
    return this.status === 403;
  }
  get isNotFound() {
    return this.status === 404;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

function isErrorBody(body: unknown): body is ApiErrorBody {
  return (
    typeof body === 'object' &&
    body !== null &&
    typeof (body as ApiErrorBody).code === 'string' &&
    typeof (body as ApiErrorBody).message === 'string'
  );
}

/** Builds an ApiError from a failed response's status and (already parsed) body. */
export function toApiError(status: number, body: unknown): ApiError {
  if (!isErrorBody(body)) {
    return new ApiError(status, UNEXPECTED_RESPONSE, `The server answered with an unexpected response (${status}).`);
  }
  const fieldErrors: Record<string, string[]> = {};
  for (const detail of body.details ?? []) {
    if (!detail || typeof detail.field !== 'string') continue;
    fieldErrors[detail.field] = [...(fieldErrors[detail.field] ?? []), ...(detail.messages ?? [])];
  }
  return new ApiError(status, body.code, body.message, fieldErrors);
}

export function networkError(): ApiError {
  return new ApiError(0, NETWORK_ERROR, 'Could not reach the server. Check your connection and try again.');
}

/** A message that is always safe to show to the user. */
export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.message;
  return 'Something went wrong. Please try again.';
}
