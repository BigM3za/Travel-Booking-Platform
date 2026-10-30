// Owner: Member 1. GEN-01, A-34. The only way to create in-app notifications.
//
//   await this.notifications.notify({
//     userId: booking.userId,
//     type: NotificationType.BOOKING_CONFIRMED,
//     title: 'Booking confirmed',
//     message: `Your flight ${flightNumber} is confirmed. Reference ${reference}.`,
//     link: { resourceType: 'FLIGHT_BOOKING', resourceId: booking._id.toString() },
//   }, session);                                 // optional: inside your transaction
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, QueryFilter, Types } from 'mongoose';
import { Paginated } from '../common/dto/paginated.dto';
import { paginate } from '../common/pagination';
import { NotificationsQueryDto } from './dto/notification.dto';
import { Notification, NotificationLink, NotificationType } from './schemas/notification.schema';

export interface NotificationInput {
  userId: string | Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  link?: NotificationLink;
}

export type NotificationPage = Paginated<Notification> & { unreadCount: number };

@Injectable()
export class NotificationsService {
  constructor(@InjectModel(Notification.name) private readonly notificationModel: Model<Notification>) {}

  async notify(input: NotificationInput, session?: ClientSession): Promise<void> {
    await this.notifyMany([input.userId], input, session);
  }

  /** The same notification for several users, e.g. every passenger of a cancelled flight (FLT-06). */
  async notifyMany(
    userIds: (string | Types.ObjectId)[],
    content: Omit<NotificationInput, 'userId'>,
    session?: ClientSession,
  ): Promise<void> {
    const unique = [...new Set(userIds.map((id) => id.toString()))];
    if (unique.length === 0) return;
    await this.notificationModel.insertMany(
      unique.map((id) => ({
        userId: new Types.ObjectId(id),
        type: content.type,
        title: content.title,
        message: content.message,
        link: content.link,
        readAt: null,
      })),
      { session },
    );
  }

  /** GET /api/notifications: the user's notifications, newest first, plus the total unread count. */
  async listForUser(userId: string, query: NotificationsQueryDto): Promise<NotificationPage> {
    const owner = new Types.ObjectId(userId);
    const filter: QueryFilter<Notification> = { userId: owner };
    if (query.unread === true) filter.readAt = null;
    if (query.unread === false) filter.readAt = { $ne: null };
    const [page, unreadCount] = await Promise.all([
      paginate(this.notificationModel, filter, query, { allowedSort: ['createdAt'], defaultSort: '-createdAt' }),
      this.notificationModel.countDocuments({ userId: owner, readAt: null }),
    ]);
    return { ...page, unreadCount };
  }

  /** PATCH /api/notifications/:id/read. Only the recipient can mark it; marking twice keeps the first readAt. */
  async markRead(userId: string, notificationId: string): Promise<Notification> {
    const owner = new Types.ObjectId(userId);
    const id = new Types.ObjectId(notificationId);
    await this.notificationModel.updateOne({ _id: id, userId: owner, readAt: null }, { $set: { readAt: new Date() } });
    const notification = await this.notificationModel.findOne({ _id: id, userId: owner }, { __v: 0 }).lean<Notification>();
    if (!notification) {
      // Another user's notification looks exactly like a missing one (ACC-11).
      throw new NotFoundException({ code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found' });
    }
    return notification;
  }
}
