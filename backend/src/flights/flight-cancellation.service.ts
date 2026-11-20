// Owner: Member 3. FLT-06: a moderator cancels one of their airline's flights.
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { assertModeratorAssignment } from '../accounts/access';
import { AuditLogService } from '../audit/audit-log.service';
import { AuditAction } from '../audit/schemas/audit-log.schema';
import type { AuthUser } from '../common/auth/auth-user';
import { FlightStatus, ProviderType } from '../common/enums';
import {
  FlightBookingsService,
  ProviderFlightCancellationEffects,
} from '../flight-bookings/flight-bookings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationType } from '../notifications/schemas/notification.schema';
import { Flight } from './schemas/flight.schema';

@Injectable()
export class FlightCancellationService {
  private readonly logger = new Logger(FlightCancellationService.name);

  constructor(
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditLogService,
    // Looked up when needed (not injected) so FlightsModule does not import FlightBookingsModule,
    // which already imports FlightsModule. Member 4 owns the booking and refund logic.
    private readonly moduleRef: ModuleRef,
  ) {}

  async cancel(flightId: string, user: AuthUser) {
    const flight = await this.flightModel.findById(flightId).lean();
    if (!flight) throw new NotFoundException({ code: 'FLIGHT_NOT_FOUND', message: 'Flight not found' });
    assertModeratorAssignment(user, ProviderType.AIRLINE, String(flight.airlineId));
    this.assertScheduled(flight.status);

    const bookings = this.moduleRef.get(FlightBookingsService, { strict: false });
    const now = new Date();
    let effects!: ProviderFlightCancellationEffects;

    const session = await this.flightModel.db.startSession();
    try {
      // withTransaction retries on write conflicts, so nothing outside the database happens inside it.
      await session.withTransaction(async () => {
        const updated = await this.flightModel.findOneAndUpdate(
          { _id: flight._id, status: FlightStatus.SCHEDULED },
          { $set: { status: FlightStatus.CANCELLED } },
          { returnDocument: 'after', session },
        );
        if (!updated) this.assertScheduled(undefined);

        effects = await bookings.cancelBookingsForFlight(flightId, session, now);

        await this.notifications.notifyMany(
          effects.passengerUserIds,
          {
            type: NotificationType.FLIGHT_CANCELLED,
            title: 'Flight cancelled',
            message: `Flight ${flight.flightNumber} was cancelled by the airline. Paid bookings are refunded in full; unpaid holds were released.`,
            link: { resourceType: 'FLIGHT', resourceId: flightId },
          },
          session,
        );

        await this.audit.log(
          {
            actor: user,
            action: AuditAction.FLIGHT_CANCELLED,
            targetType: 'FLIGHT',
            targetId: flightId,
            details: {
              flightNumber: flight.flightNumber,
              expiredBookings: effects.expiredBookingIds.length,
              cancelledBookings: effects.cancelledBookingIds.length,
              refunds: effects.refundIds.length,
            },
          },
          session,
        );
      });
    } finally {
      await session.endSession();
    }

    // After the commit: send the refunds to Stripe through Member 4 and Member 6.
    // A failure here must not undo the cancellation; the refund records stay PENDING.
    try {
      await bookings.processProviderCancellationRefunds(effects.refundIds);
    } catch (error) {
      this.logger.error(`Refund processing failed for flight ${flightId}: ${String(error)}`);
    }

    return {
      flightId,
      status: FlightStatus.CANCELLED,
      expiredBookings: effects.expiredBookingIds.length,
      cancelledBookings: effects.cancelledBookingIds.length,
      refundsCreated: effects.refundIds.length,
    };
  }

  private assertScheduled(status: FlightStatus | undefined): void {
    if (status !== FlightStatus.SCHEDULED) {
      throw new ConflictException({
        code: 'FLIGHT_NOT_CANCELLABLE',
        message: 'Only Scheduled flights can be cancelled',
      });
    }
  }
}