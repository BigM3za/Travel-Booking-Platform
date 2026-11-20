// Owner: Member 1. GEN-05: the list envelope returned by every list endpoint.
import { ApiProperty } from '@nestjs/swagger';

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** Swagger model of the envelope; use @ApiPaginatedResponse(ItemDto) to document a list endpoint. */
export class PaginatedDto<T> implements Paginated<T> {
  items: T[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ example: 42, description: 'Total number of matching items.' })
  total: number;

  @ApiProperty({ example: 5 })
  totalPages: number;
}
