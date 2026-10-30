// Owner: Member 1. Swagger model of the single error shape (common/errors.ts).
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ApiErrorBody, ApiErrorDetail } from '../errors';

export class ApiErrorDetailDto implements ApiErrorDetail {
  @ApiProperty({ example: 'limit' })
  field: string;

  @ApiProperty({ example: ['limit must not be greater than 50'] })
  messages: string[];
}

export class ApiErrorDto implements ApiErrorBody {
  @ApiProperty({ example: 400 })
  statusCode: number;

  @ApiProperty({ example: 'Bad Request' })
  error: string;

  @ApiProperty({ example: 'VALIDATION_FAILED', description: 'Stable machine-readable code.' })
  code: string;

  @ApiProperty({ example: 'Validation failed' })
  message: string;

  @ApiPropertyOptional({ type: [ApiErrorDetailDto], description: 'Field-level errors (GEN-02).' })
  details?: ApiErrorDetailDto[];

  @ApiProperty({ example: '/api/cities?limit=60' })
  path: string;

  @ApiProperty({ example: '2026-11-03T10:00:00.000Z' })
  timestamp: string;
}
