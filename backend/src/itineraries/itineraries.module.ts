// Owner: Member 7. Registers this module's schemas, controllers and services.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AccountsModule } from '../accounts/accounts.module';
import { ExchangeRatesModule } from '../exchange-rates/exchange-rates.module';
import { ModerationModule } from '../moderation/moderation.module';
import { ReferenceDataModule } from '../reference-data/reference-data.module';
import { Country, CountrySchema } from '../reference-data/schemas/country.schema';
import { City, CitySchema } from '../reference-data/schemas/city.schema';
import { UploadsModule } from '../uploads/uploads.module';
import { ActivitiesController } from './activities.controller';
import { BudgetsController } from './budgets.controller';
import { ItinerariesController } from './itineraries.controller';
import { ItineraryModeration } from './itinerary-moderation';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { TransportCostsController } from './transport-costs.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Itinerary.name, schema: ItinerarySchema },
      { name: Country.name, schema: CountrySchema },
      { name: City.name, schema: CitySchema },
    ]),
    AccountsModule,
    ModerationModule,
    ReferenceDataModule,
    UploadsModule,
    ExchangeRatesModule,
  ],
  controllers: [
    ItinerariesController,
    ActivitiesController,
    BudgetsController,
    TransportCostsController,
  ],
  providers: [ItinerariesService, ItineraryModeration],
  exports: [MongooseModule, ItinerariesService],
})
export class ItinerariesModule {}
