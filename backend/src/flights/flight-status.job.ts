// Owner: Member 3. FLT-30, A-38: a scheduled job sets Departed once the departure time has passed.
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model } from 'mongoose';
import { FlightStatus } from '../common/enums';
import { Flight } from './schemas/flight.schema';

@Injectable()
export class FlightStatusJob {
  private readonly logger = new Logger(FlightStatusJob.name);

  constructor(@InjectModel(Flight.name) private readonly flightModel: Model<Flight>) {}

  /** Runs every minute. */
  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    try {
      const count = await this.markDeparted();
      if (count > 0) this.logger.log(`Marked ${count} flight(s) as DEPARTED`);
    } catch (err) {
      this.logger.error('Departed job failed', err instanceof Error ? err.stack : String(err));
    }
  }

  /** One conditional update: only SCHEDULED flights whose departure has passed. Returns how many changed. */
  async markDeparted(now: Date = new Date()): Promise<number> {
    const result = await this.flightModel.updateMany(
      { status: FlightStatus.SCHEDULED, departureAt: { $lte: now } },
      { $set: { status: FlightStatus.DEPARTED } },
    );
    return result.modifiedCount;
  }
}
