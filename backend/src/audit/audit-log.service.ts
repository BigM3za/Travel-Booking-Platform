// Owner: Member 1. GEN-07, A-33. The only way to write the audit log (append-only).
//
//   await this.audit.log({
//     actor: user,                                   // the AuthUser doing it (admin or moderator)
//     action: AuditAction.ACCOUNT_SUSPENDED,
//     targetType: 'USER',
//     targetId: userId,
//     details: { reason },
//   }, session);                                     // optional: inside your transaction
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, QueryFilter, Types } from 'mongoose';
import { Paginated } from '../common/dto/paginated.dto';
import { Role } from '../common/enums';
import { paginate } from '../common/pagination';
import { AuditLogQueryDto } from './dto/audit-log.dto';
import { AuditAction, AuditLog } from './schemas/audit-log.schema';

export interface AuditEntryInput {
  actor: { id: string; role: Role };
  action: AuditAction;
  targetType: string;
  targetId: string;
  /** Small context object, e.g. { reason }. Keys that look like secrets are dropped. */
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY = /password|token|secret|hash|card/i;

/** Removes keys that look sensitive, at any depth, so they never reach the audit log. */
export function sanitizeDetails(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeDetails);
  if (value && typeof value === 'object' && !(value instanceof Date) && !(value instanceof Types.ObjectId)) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SENSITIVE_KEY.test(key))
        .map(([key, v]) => [key, sanitizeDetails(v)]),
    );
  }
  return value;
}

@Injectable()
export class AuditLogService {
  constructor(@InjectModel(AuditLog.name) private readonly auditModel: Model<AuditLog>) {}

  async log(entry: AuditEntryInput, session?: ClientSession): Promise<void> {
    await this.auditModel.create(
      [
        {
          actorId: new Types.ObjectId(entry.actor.id),
          actorRole: entry.actor.role,
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId,
          details: sanitizeDetails(entry.details ?? {}) as Record<string, unknown>,
        },
      ],
      { session },
    );
  }

  /** Data for GET /api/admin/audit-logs (Member 2's endpoint): filtered, newest first, paginated. */
  list(query: AuditLogQueryDto): Promise<Paginated<AuditLog>> {
    const filter: QueryFilter<AuditLog> = {};
    if (query.action) filter.action = query.action;
    if (query.actorId) filter.actorId = new Types.ObjectId(query.actorId);
    if (query.targetType) filter.targetType = query.targetType;
    if (query.targetId) filter.targetId = query.targetId;
    if (query.from || query.to) {
      filter.createdAt = { ...(query.from ? { $gte: query.from } : {}), ...(query.to ? { $lte: query.to } : {}) };
    }
    return paginate(this.auditModel, filter, query, { allowedSort: ['createdAt', 'action'], defaultSort: '-createdAt' });
  }
}
