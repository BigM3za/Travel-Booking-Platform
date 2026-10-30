// Owner: Member 1. GEN-05, A-14: the shared pagination and sort query for every list endpoint.
// Extend it with your endpoint's filters:
//   export class FlightSearchQueryDto extends ListQueryDto { @IsString() from: string; ... }
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../constants';

export class ListQueryDto {
  @ApiPropertyOptional({ description: 'Page number, starting at 1.', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ description: 'Items per page (GEN-05).', default: DEFAULT_PAGE_SIZE, minimum: 1, maximum: MAX_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  limit: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({
    description: 'Sort field; prefix with "-" for descending, e.g. "-createdAt". Each endpoint lists its allowed fields.',
    example: 'name',
  })
  @IsOptional()
  @IsString()
  @Matches(/^-?[A-Za-z][A-Za-z0-9_.]*$/, { message: 'sort must be a field name, optionally prefixed with "-"' })
  sort?: string;
}
