// Owner: Member 4. Registers this module's schemas; add controllers and services here.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Payment, PaymentSchema } from '../payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../payments/schemas/refund.schema';
import { FlightsModule } from '../flights/flights.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { PaymentsModule } from '../payments/payments.module';
import { FlightBookingCompletionJob } from './flight-booking-completion.job';
import { FlightBookingExpiryJob } from './flight-booking-expiry.job';
import { FlightBookingsController, FlightReservationsController } from './flight-bookings.controller';
import { FlightBookingsService } from './flight-bookings.service';
import { FlightBooking, FlightBookingSchema } from './schemas/flight-booking.schema';

@Module({
  imports: [
    FlightsModule,
    ReferenceDataModule,
    forwardRef(() => PaymentsModule),
    MongooseModule.forFeature([
      { name: FlightBooking.name, schema: FlightBookingSchema },
      { name: Payment.name, schema: PaymentSchema },
      { name: Refund.name, schema: RefundSchema },
    ]),
  ],
  controllers: [FlightBookingsController, FlightReservationsController],
  providers: [FlightBookingsService, FlightBookingExpiryJob, FlightBookingCompletionJob],
  exports: [MongooseModule, FlightBookingsService],
})
export class FlightBookingsModule {}
