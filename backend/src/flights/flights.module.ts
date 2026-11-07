// Owner: Member 3. Registers this module's schemas; add controllers and services here.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airline, AirlineSchema } from './schemas/airline.schema';
import { Flight, FlightSchema } from './schemas/flight.schema';

import { AirlinesService } from './airlines.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Airline.name, schema: AirlineSchema },
      { name: Flight.name, schema: FlightSchema },
    ]),
  ],
  providers: [AirlinesService],
  exports: [MongooseModule, AirlinesService],
})
export class FlightsModule {}
