// Owner: Member 5. Hotels catalog, rooms, availability, search and reviews.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
//
// AccountsModule, PaymentsModule and HotelBookingsModule import this module, so it must not import them
// (or anything that imports them) back. Models owned by others that are read here (City, Country, HotelBooking, Itinerary, User) are
// registered with forFeature instead, which is read-only use of their schema.
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../accounts/schemas/user.schema';
import { AuditModule } from '../audit/audit.module';
import { HotelBooking, HotelBookingSchema } from '../hotel-bookings/schemas/hotel-booking.schema';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { City, CitySchema } from '../reference-data/schemas/city.schema';
import { Country, CountrySchema } from '../reference-data/schemas/country.schema';
import { UploadsModule } from '../uploads/uploads.module';
import { AvailabilityService } from './availability.service';
import { HotelSearchService } from './hotel-search.service';
import { HotelsController } from './hotels.controller';
import { HotelsService } from './hotels.service';
import { ItineraryHotelsController } from './itinerary-hotels.controller';
import { ReviewModeration } from './review-moderation';
import { BookingReviewsController, ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';
import { RoomAvailabilityService } from './room-availability.service';
import { RoomsController } from './rooms.controller';
import { RoomsService } from './rooms.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { Review, ReviewSchema } from './schemas/review.schema';
import { RoomNight, RoomNightSchema } from './schemas/room-night.schema';
import { Room, RoomSchema } from './schemas/room.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Hotel.name, schema: HotelSchema },
      { name: Room.name, schema: RoomSchema },
      { name: RoomNight.name, schema: RoomNightSchema },
      { name: Review.name, schema: ReviewSchema },
      { name: City.name, schema: CitySchema },
      { name: Country.name, schema: CountrySchema },
      { name: HotelBooking.name, schema: HotelBookingSchema },
      { name: Itinerary.name, schema: ItinerarySchema },
      { name: User.name, schema: UserSchema },
    ]),
    UploadsModule,
    AuditModule,
  ],
  controllers: [
    HotelsController,
    RoomsController,
    ItineraryHotelsController,
    BookingReviewsController,
    ReviewsController,
  ],
  providers: [
    HotelsService,
    RoomsService,
    RoomAvailabilityService,
    AvailabilityService,
    HotelSearchService,
    ReviewsService,
    ReviewModeration,
  ],
  exports: [MongooseModule, HotelsService, AvailabilityService],
})
export class HotelsModule {}
