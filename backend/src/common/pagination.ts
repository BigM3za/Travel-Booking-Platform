// Owner: Member 1. GEN-05: one helper for every paginated, sorted list.
//
//   return paginate(this.cityModel, { countryCode: query.countryCode }, query, {
//     allowedSort: ['name'],
//     defaultSort: 'name',
//   });
import { BadRequestException } from '@nestjs/common';
import { Model, QueryFilter, SortOrder } from 'mongoose';
import { ListQueryDto } from './dto/list-query.dto';
import { Paginated } from './dto/paginated.dto';
import { ErrorCode } from './errors';

export interface PaginateOptions {
  /** Fields the client may sort by. */
  allowedSort: string[];
  /** Used when the client sends no sort, e.g. "-createdAt". */
  defaultSort: string;
  /** Mongoose projection, e.g. { passwordHash: 0 } or "name code". Default: everything except __v. */
  projection?: Record<string, 0 | 1> | string;
}

/** "-createdAt" becomes { createdAt: -1 }. Rejects fields that aren't allowed with 400 INVALID_SORT. */
export function parseSort(sort: string | undefined, options: PaginateOptions): Record<string, SortOrder> {
  const value = sort ?? options.defaultSort;
  const descending = value.startsWith('-');
  const field = descending ? value.slice(1) : value;
  if (!options.allowedSort.includes(field)) {
    throw new BadRequestException({
      code: ErrorCode.INVALID_SORT,
      message: `Cannot sort by "${field}". Allowed: ${options.allowedSort.join(', ')}`,
      details: [{ field: 'sort', messages: [`must be one of ${options.allowedSort.join(', ')}, optionally prefixed with "-"`] }],
    });
  }
  // _id as a tie-breaker keeps pages stable when many items share the sort value.
  return { [field]: descending ? -1 : 1, ...(field === '_id' ? {} : { _id: 1 }) };
}

export async function paginate<T>(
  model: Model<T>,
  filter: QueryFilter<T>,
  query: ListQueryDto,
  options: PaginateOptions,
): Promise<Paginated<T>> {
  const page = query.page ?? 1;
  const limit = query.limit;
  const sort = parseSort(query.sort, options);
  const [items, total] = await Promise.all([
    model
      .find(filter, options.projection ?? { __v: 0 })
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean<T[]>()
      .exec(),
    model.countDocuments(filter).exec(),
  ]);
  return { items, page, limit, total, totalPages: Math.ceil(total / limit) };
}
