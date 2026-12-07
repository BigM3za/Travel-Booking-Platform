// Owner: Member 1 (schema and AuditLogService). Member 2 serves GET /api/admin/audit-logs.
// GEN-07, A-33. Append-only: written only through AuditLogService.log(), never updated or deleted.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { Role } from '../../common/enums';

/** A-33: the audited actions. */
export enum AuditAction {
  MODERATOR_CREATED = 'MODERATOR_CREATED',
  ACCOUNT_SUSPENDED = 'ACCOUNT_SUSPENDED',
  ACCOUNT_REACTIVATED = 'ACCOUNT_REACTIVATED',
  PASSWORD_RESET_BY_ADMIN = 'PASSWORD_RESET_BY_ADMIN',
  PROVIDER_DEACTIVATED = 'PROVIDER_DEACTIVATED',
  PROVIDER_REACTIVATED = 'PROVIDER_REACTIVATED',
  REPORT_DISMISSED = 'REPORT_DISMISSED',
  CONTENT_HIDDEN = 'CONTENT_HIDDEN',
  CONTENT_UNHIDDEN = 'CONTENT_UNHIDDEN',
  CONTENT_DELETED = 'CONTENT_DELETED',
  FLIGHT_CANCELLED = 'FLIGHT_CANCELLED',
  // Member 5 (A-33): hotel creation by an admin, and room changes by the hotel's moderator.
  HOTEL_CREATED = 'HOTEL_CREATED',
  // Member 3 (A-33): airline creation by an admin.
  AIRLINE_CREATED = 'AIRLINE_CREATED',
  ROOM_DEACTIVATED = 'ROOM_DEACTIVATED',
  ROOM_REACTIVATED = 'ROOM_REACTIVATED',
  ROOM_DELETED = 'ROOM_DELETED',
  ROOM_DATES_BLOCKED = 'ROOM_DATES_BLOCKED',
  ROOM_DATES_UNBLOCKED = 'ROOM_DATES_UNBLOCKED',
}

@Schema({ collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  actorId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(Role) })
  actorRole: Role;

  @Prop({ type: String, required: true, enum: Object.values(AuditAction) })
  action: AuditAction;

  /** e.g. "USER", "AIRLINE", "HOTEL", "POST", "COMMENT", "REVIEW", "ITINERARY", "REPORT", "FLIGHT", "ROOM". */
  @Prop({ type: String, required: true })
  targetType: string;

  @Prop({ type: String, required: true })
  targetId: string;

  /** Small context object, e.g. { reason, reportId }. Never secrets or passwords. */
  @Prop({ type: SchemaTypes.Mixed, default: {} })
  details: Record<string, unknown>;

  createdAt: Date;
}

export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);

// GET /api/admin/audit-logs: newest first, filter by action, actor or target.
AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ action: 1, createdAt: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
AuditLogSchema.index({ targetType: 1, targetId: 1 });
