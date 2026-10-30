// Owner: Member 1. The single error shape of the API (CLAUDE.md, GEN-02, GEN-13).
// Every error response, from any module, looks like ApiErrorBody. See docs/contracts/api-conventions.md.
import { BadRequestException, ValidationError } from '@nestjs/common';

export interface ApiErrorDetail {
  /** Dotted path of the field, e.g. "passengers.0.fullName". */
  field: string;
  messages: string[];
}

export interface ApiErrorBody {
  statusCode: number;
  /** HTTP reason phrase, e.g. "Bad Request". */
  error: string;
  /** Stable machine-readable code, e.g. "VALIDATION_FAILED" or "NOT_ENOUGH_SEATS". */
  code: string;
  message: string;
  details?: ApiErrorDetail[];
  path: string;
  timestamp: string;
}

/** Codes produced by the shared layer. Modules add their own (UPPER_SNAKE_CASE) when they throw. */
export const ErrorCode = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  INVALID_ID: 'INVALID_ID',
  INVALID_SORT: 'INVALID_SORT',
  DUPLICATE: 'DUPLICATE',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

/** Flattens class-validator errors (including nested DTOs and arrays) into field-level details. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): ApiErrorDetail[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = error.constraints ? [{ field, messages: Object.values(error.constraints) }] : [];
    return [...own, ...flattenValidationErrors(error.children ?? [], field)];
  });
}

/** exceptionFactory for the global ValidationPipe. */
export function validationExceptionFactory(errors: ValidationError[]): BadRequestException {
  return new BadRequestException({
    code: ErrorCode.VALIDATION_FAILED,
    message: 'Validation failed',
    details: flattenValidationErrors(errors),
  });
}
