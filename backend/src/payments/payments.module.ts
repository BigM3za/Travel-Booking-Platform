// Owner: Member 6. Registers this module's schemas; add controllers and services here.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FlightsModule } from '../flights/flights.module';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { HotelsModule } from '../hotels/hotels.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import {
  BookingPoliciesController,
  HotelCancellationController,
  PaymentsController,
  RefundsController,
} from './payments.controller';
import { PaymentExpiryJob } from './payment-expiry.job';
import { PaymentsService } from './payments.service';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { Refund, RefundSchema } from './schemas/refund.schema';
import { WebhookEvent, WebhookEventSchema } from './schemas/webhook-event.schema';

@Module({
  imports: [
    forwardRef(() => FlightBookingsModule),
    FlightsModule,
    HotelBookingsModule,
    HotelsModule,
    NotificationsModule,
    ReferenceDataModule,
    MongooseModule.forFeature([
      { name: Payment.name, schema: PaymentSchema },
      { name: Refund.name, schema: RefundSchema },
      { name: WebhookEvent.name, schema: WebhookEventSchema },
    ]),
  ],
  controllers: [BookingPoliciesController, HotelCancellationController, PaymentsController, RefundsController],
  providers: [PaymentsService, PaymentExpiryJob],
  exports: [MongooseModule, PaymentsService],
})
export class PaymentsModule {}
