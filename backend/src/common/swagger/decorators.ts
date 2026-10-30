// Owner: Member 1. Swagger helpers so every endpoint documents its list envelope and errors the same way.
import { applyDecorators, Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { PaginatedDto } from '../dto/paginated.dto';
import { ApiErrorDto } from './api-error.dto';

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'Validation failed or bad request (code VALIDATION_FAILED, INVALID_ID, ...)',
  401: 'Not logged in or session expired',
  403: 'Logged in but not allowed (role, ownership or moderator assignment)',
  404: 'Not found (or not yours)',
  409: 'Conflict with the current state (e.g. not enough seats, illegal booking transition)',
  422: 'Unprocessable (e.g. no exchange rate available)',
  503: 'An external service is unavailable',
};

/** Documents the error responses of an endpoint with the shared ApiErrorDto, e.g. @ApiStandardErrors(400, 404). */
export function ApiStandardErrors(...statuses: number[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({ status, type: ApiErrorDto, description: ERROR_DESCRIPTIONS[status] ?? 'Error' }),
    ),
  );
}

/** Documents a 200 list response: the GEN-05 envelope with items of the given DTO. */
export function ApiPaginatedResponse<TModel extends Type<unknown>>(model: TModel, description?: string) {
  return applyDecorators(
    ApiExtraModels(PaginatedDto, model),
    ApiOkResponse({
      description: description ?? 'One page of results',
      schema: {
        allOf: [
          { $ref: getSchemaPath(PaginatedDto) },
          { properties: { items: { type: 'array', items: { $ref: getSchemaPath(model) } } } },
        ],
      },
    }),
  );
}
