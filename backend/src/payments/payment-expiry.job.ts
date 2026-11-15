import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PaymentsService } from './payments.service';

@Injectable()
export class PaymentExpiryJob {
  private readonly logger = new Logger(PaymentExpiryJob.name);

  constructor(private readonly payments: PaymentsService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async run(): Promise<void> {
    try {
      const count = await this.payments.cancelExpiredPaymentIntents();
      if (count) this.logger.log(`Cancelled ${count} expired Stripe PaymentIntent(s)`);
    } catch (error) {
      this.logger.error('PaymentIntent expiry job failed', error instanceof Error ? error.stack : String(error));
    }
  }
}
