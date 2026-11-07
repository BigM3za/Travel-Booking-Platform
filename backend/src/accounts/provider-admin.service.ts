import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { ProviderType } from '../common/enums';
import { AirlinesService } from '../flights/airlines.service';
import { HotelsService } from '../hotels/hotels.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { User } from './schemas/user.schema';
@Injectable()
export class ProviderAdminService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly airlines: AirlinesService,
    private readonly hotels: HotelsService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}
  async setActive(actor: AuthUser, type: 'airline' | 'hotel', id: string, isActive: boolean) {
    return this.connection.transaction(async (transaction) => {
      const provider =
        type === 'airline'
          ? await this.airlines.setActive(id, isActive, transaction)
          : await this.hotels.setActive(id, isActive, transaction);
      const providerType = type === 'airline' ? ProviderType.AIRLINE : ProviderType.HOTEL;
      await this.audit.log(
        {
          actor,
          action: isActive ? AuditAction.PROVIDER_REACTIVATED : AuditAction.PROVIDER_DEACTIVATED,
          targetType: providerType,
          targetId: id,
        },
        transaction,
      );
      const moderators = await this.users
        .find({ 'moderatorAssignment.providerType': providerType, 'moderatorAssignment.providerId': id })
        .select('_id')
        .session(transaction);
      await this.notifications.notifyMany(
        moderators.map((user) => user._id),
        {
          type: isActive ? NotificationType.PROVIDER_REACTIVATED : NotificationType.PROVIDER_DEACTIVATED,
          title: isActive ? 'Provider reactivated' : 'Provider deactivated',
          message: isActive
            ? 'Your provider is active again.'
            : 'Your provider is unavailable for new bookings. Existing confirmed bookings remain valid.',
          link: { resourceType: providerType, resourceId: id },
        },
        transaction,
      );
      return { id: provider._id.toString(), type, name: provider.name, isActive: provider.isActive };
    });
  }
}
