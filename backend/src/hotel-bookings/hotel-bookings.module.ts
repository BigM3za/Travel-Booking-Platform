// Owner: Member 6. Registers this module's schemas; add controllers and services here.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { HotelsModule } from '../hotels/hotels.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { HotelBookingJobs } from './hotel-booking-jobs';
import { HotelBookingsController } from './hotel-bookings.controller';
import { HotelReservationsController } from './hotel-bookings.controller';
import { HotelBookingsService } from './hotel-bookings.service';
import { User, UserSchema } from '../accounts/schemas/user.schema';
import { Payment, PaymentSchema } from '../payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../payments/schemas/refund.schema';
import { HotelBooking, HotelBookingSchema } from './schemas/hotel-booking.schema';

@Module({
  imports: [
    HotelsModule,
    ReferenceDataModule,
    MongooseModule.forFeature([
      { name: HotelBooking.name, schema: HotelBookingSchema },
      // PAY-03: read-only access to this booking's payment and refund status. Registered here (not by
      // importing PaymentsModule) because PaymentsModule already imports this module.
      { name: Payment.name, schema: PaymentSchema },
      { name: Refund.name, schema: RefundSchema },
      // HTL-22: read-only, for the guest's name in the moderator's reservations list.
      { name: User.name, schema: UserSchema },
    ]),
  ],
  controllers: [HotelBookingsController, HotelReservationsController],
  providers: [HotelBookingsService, HotelBookingJobs],
  exports: [MongooseModule, HotelBookingsService],
})
export class HotelBookingsModule {}
