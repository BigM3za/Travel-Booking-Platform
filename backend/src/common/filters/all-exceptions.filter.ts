// Owner: Member 1. Turns every exception into the single error shape (common/errors.ts).
//
// Modules throw Nest exceptions with an optional code, e.g.
//   throw new ConflictException({ code: 'NOT_ENOUGH_SEATS', message: 'Only 2 seats left in Economy' });
// and this filter does the rest. Unknown errors become a 500 without leaking internals.
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { Error as MongooseError } from 'mongoose';
import { ApiErrorBody, ApiErrorDetail, ErrorCode } from '../errors';

const DEFAULT_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'UNPROCESSABLE_ENTITY',
  423: 'LOCKED',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

interface Normalized {
  statusCode: number;
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

function fromHttpException(exception: HttpException): Normalized {
  const statusCode = exception.getStatus();
  const response = exception.getResponse();
  const defaultCode = DEFAULT_CODES[statusCode] ?? 'ERROR';
  if (typeof response === 'string') return { statusCode, code: defaultCode, message: response };

  const body = response as { code?: unknown; message?: unknown; details?: unknown };
  const message = Array.isArray(body.message)
    ? body.message.join('; ')
    : typeof body.message === 'string'
      ? body.message
      : exception.message;
  return {
    statusCode,
    code: typeof body.code === 'string' ? body.code : defaultCode,
    message,
    details: Array.isArray(body.details) ? (body.details as ApiErrorDetail[]) : undefined,
  };
}

function normalize(exception: unknown): Normalized {
  if (exception instanceof HttpException) return fromHttpException(exception);

  if (exception instanceof MongooseError.ValidationError) {
    return {
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.VALIDATION_FAILED,
      message: 'Validation failed',
      details: Object.entries(exception.errors).map(([field, err]) => ({ field, messages: [err.message] })),
    };
  }

  if (exception instanceof MongooseError.CastError) {
    return {
      statusCode: HttpStatus.BAD_REQUEST,
      code: ErrorCode.INVALID_ID,
      message: `Invalid value for ${exception.path}`,
      details: [{ field: exception.path, messages: [`"${String(exception.value)}" is not a valid ${exception.kind}`] }],
    };
  }

  const mongo = exception as { code?: unknown; keyValue?: Record<string, unknown> };
  if (mongo?.code === 11000) {
    const fields = Object.keys(mongo.keyValue ?? {});
    return {
      statusCode: HttpStatus.CONFLICT,
      code: ErrorCode.DUPLICATE,
      message: fields.length ? `Duplicate value for ${fields.join(', ')}` : 'Duplicate value',
      details: fields.map((field) => ({ field, messages: ['already exists'] })),
    };
  }

  return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, code: ErrorCode.INTERNAL_ERROR, message: 'Internal server error' };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const normalized = normalize(exception);

    if (normalized.statusCode >= 500) {
      this.logger.error(
        `${request.method} ${request.originalUrl}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ApiErrorBody = {
      statusCode: normalized.statusCode,
      error: STATUS_CODES[normalized.statusCode] ?? 'Error',
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details && normalized.details.length > 0 ? { details: normalized.details } : {}),
      path: request.originalUrl,
      timestamp: new Date().toISOString(),
    };
    response.status(normalized.statusCode).json(body);
  }
}
