import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FlightBookingsService } from './flight-bookings.service';

@Injectable()
export class FlightBookingExpiryJob {
  private readonly logger = new Logger(FlightBookingExpiryJob.name);

  constructor(private readonly flightBookings: FlightBookingsService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    try {
      const count = await this.flightBookings.expireExpiredHolds();
      if (count > 0) this.logger.log(`Expired ${count} flight booking hold(s)`);
    } catch (error) {
      this.logger.error('Flight booking expiry job failed', error instanceof Error ? error.stack : String(error));
    }
  }
}
