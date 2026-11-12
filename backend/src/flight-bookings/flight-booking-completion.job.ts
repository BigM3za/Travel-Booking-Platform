import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FlightBookingsService } from './flight-bookings.service';

@Injectable()
export class FlightBookingCompletionJob {
  private readonly logger = new Logger(FlightBookingCompletionJob.name);

  constructor(private readonly flightBookings: FlightBookingsService) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async run(): Promise<void> {
    try {
      const count = await this.flightBookings.completeFinishedBookings();
      if (count > 0) this.logger.log(`Completed ${count} flight booking(s)`);
    } catch (error) {
      this.logger.error('Flight booking completion job failed', error instanceof Error ? error.stack : String(error));
    }
  }
}
