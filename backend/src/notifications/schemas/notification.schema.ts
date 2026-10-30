// Owner: Member 1. GEN-01, A-34. Written only through NotificationsService.notify() (Phase 3).
// Its own collection: one user has an unbounded number of notifications, and they are listed
// and marked read independently.
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

/** A-34: the events that notify a user. */
export enum NotificationType {
  BOOKING_CONFIRMED = 'BOOKING_CONFIRMED',
  BOOKING_CANCELLED = 'BOOKING_CANCELLED',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  REFUND_CREATED = 'REFUND_CREATED',
  REFUND_STATUS_CHANGED = 'REFUND_STATUS_CHANGED',
  FLIGHT_SCHEDULE_CHANGED = 'FLIGHT_SCHEDULE_CHANGED',
  FLIGHT_CANCELLED = 'FLIGHT_CANCELLED',
  ACCOUNT_SUSPENDED = 'ACCOUNT_SUSPENDED',
  ACCOUNT_REACTIVATED = 'ACCOUNT_REACTIVATED',
  PROVIDER_DEACTIVATED = 'PROVIDER_DEACTIVATED',
  PROVIDER_REACTIVATED = 'PROVIDER_REACTIVATED',
}

@Schema({ _id: false })
export class NotificationLink {
  /** e.g. "FLIGHT_BOOKING", "HOTEL_BOOKING", "REFUND", "AIRLINE", "HOTEL". */
  @Prop({ type: String, required: true })
  resourceType: string;

  @Prop({ type: String, required: true })
  resourceId: string;
}
const NotificationLinkSchema = SchemaFactory.createForClass(NotificationLink);

@Schema({ collection: 'notifications', timestamps: true })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: Object.values(NotificationType) })
  type: NotificationType;

  @Prop({ type: String, required: true, maxlength: 200 })
  title: string;

  @Prop({ type: String, required: true, maxlength: 2000 })
  message: string;

  @Prop({ type: NotificationLinkSchema })
  link?: NotificationLink;

  /** null = unread. PATCH /api/notifications/:id/read sets it. */
  @Prop({ type: Date, default: null })
  readAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);

// GET /api/notifications (newest first) and the unread count.
NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, readAt: 1 });
