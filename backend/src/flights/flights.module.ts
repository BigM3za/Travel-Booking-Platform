// Owner: Member 3. Registers this module's schemas, controllers and services.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { NotificationsModule } from '../notifications/notifications.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AirlineFlightsService } from './airline-flights.service';
import { AirlineLogoService } from './airline-logo.service';
import { AirlinesController } from './airlines.controller';
import { AirlinesService } from './airlines.service';
import { AirportsController } from './airports.controller';
import { AirportsService } from './airports.service';
import { CabinInventoryService } from './cabin-inventory.service';
import { FlightCancellationService } from './flight-cancellation.service';
import { FlightDetailsService } from './flight-details.service';
import { FlightSearchService } from './flight-search.service';
import { FlightStatusJob } from './flight-status.job';
import { FlightsController } from './flights.controller';
import { FlightsService } from './flights.service';
import { ItineraryFlightsController } from './itinerary-flights.controller';
import { ItineraryFlightsService } from './itinerary-flights.service';
import { Airline, AirlineSchema } from './schemas/airline.schema';
import { Flight, FlightSchema } from './schemas/flight.schema';

@Module({
  imports: [
    ReferenceDataModule,
    AuditModule,
    NotificationsModule,
    UploadsModule,
    MongooseModule.forFeature([
      { name: Airline.name, schema: AirlineSchema },
      { name: Flight.name, schema: FlightSchema },
      // Read-only here: used to check bookings of our own flights (FLT-05, FLT-06). Member 4 owns writes.
      { name: FlightBooking.name, schema: FlightBookingSchema },
      // Read-only here: ITN-26 reads the itinerary's first city and dates. Member 7 owns writes.
      { name: Itinerary.name, schema: ItinerarySchema },
    ]),
  ],
  controllers: [AirlinesController, AirportsController, FlightsController, ItineraryFlightsController],
  providers: [
    AirlinesService,
    AirlineFlightsService,
    AirlineLogoService,
    AirportsService,
    CabinInventoryService,
    FlightCancellationService,
    FlightsService,
    FlightDetailsService,
    FlightSearchService,
    ItineraryFlightsService,
    FlightStatusJob,
  ],
  exports: [MongooseModule, AirlinesService, CabinInventoryService, FlightsService, FlightSearchService],
})
export class FlightsModule {}