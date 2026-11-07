// Owner: Member 5. Registers this module's schemas; add controllers and services here.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { Room, RoomSchema } from './schemas/room.schema';
import { RoomNight, RoomNightSchema } from './schemas/room-night.schema';
import { Review, ReviewSchema } from './schemas/review.schema';

import { HotelsService } from './hotels.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Hotel.name, schema: HotelSchema },
      { name: Room.name, schema: RoomSchema },
      { name: RoomNight.name, schema: RoomNightSchema },
      { name: Review.name, schema: ReviewSchema },
    ]),
  ],
  providers: [HotelsService],
  exports: [MongooseModule, HotelsService],
})
export class HotelsModule {}
