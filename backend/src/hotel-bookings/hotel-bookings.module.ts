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
import { HotelBooking, HotelBookingSchema } from './schemas/hotel-booking.schema';
import { Refund, RefundSchema } from '../payments/schemas/refund.schema';

@Module({
  imports: [
    HotelsModule,
    ReferenceDataModule,
    MongooseModule.forFeature([
      { name: HotelBooking.name, schema: HotelBookingSchema },
      { name: Refund.name, schema: RefundSchema },
    ]),
  ],
  controllers: [HotelBookingsController, HotelReservationsController],
  providers: [HotelBookingsService, HotelBookingJobs],
  exports: [MongooseModule, HotelBookingsService],
})
export class HotelBookingsModule {}
