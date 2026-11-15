import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { HotelBookingsService } from './hotel-bookings.service';

@Injectable()
export class HotelBookingJobs {
  private readonly logger = new Logger(HotelBookingJobs.name);

  constructor(private readonly bookings: HotelBookingsService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    try {
      const expired = await this.bookings.expireExpiredHolds();
      const completed = await this.bookings.completePastBookings();
      if (expired) this.logger.log(`Expired ${expired} hotel booking hold(s)`);
      if (completed) this.logger.log(`Completed ${completed} past hotel booking(s)`);
    } catch (error) {
      this.logger.error('Hotel booking lifecycle job failed', error instanceof Error ? error.stack : String(error));
    }
  }
}
