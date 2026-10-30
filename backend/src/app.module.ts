// Owner: Member 1. Root module. Changes go through the Team Leader as a small separate PR.
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { Connection } from 'mongoose';
import { AccountsModule } from './accounts/accounts.module';
import { AuditModule } from './audit/audit.module';
import { BlogModule } from './blog/blog.module';
import { AppEnv, validateEnv } from './config/env.validation';
import { removeVersionKeyFromJson } from './database/json.plugin';
import { ExchangeRatesModule } from './exchange-rates/exchange-rates.module';
import { FlightBookingsModule } from './flight-bookings/flight-bookings.module';
import { FlightsModule } from './flights/flights.module';
import { HotelBookingsModule } from './hotel-bookings/hotel-bookings.module';
import { HotelsModule } from './hotels/hotels.module';
import { ItinerariesModule } from './itineraries/itineraries.module';
import { ModerationModule } from './moderation/moderation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PaymentsModule } from './payments/payments.module';
import { ReferenceDataModule } from './reference-data/reference-data.module';
import { UploadsModule } from './uploads/uploads.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      // Tests never read backend/.env, so they can never reach the shared Atlas database.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
        dbName: config.get('MONGODB_DB_NAME', { infer: true }),
        connectionFactory: (connection: Connection) => connection.plugin(removeVersionKeyFromJson),
      }),
    }),
    ScheduleModule.forRoot(), // for the hold-expiry, completion and Departed jobs (Members 3, 4, 6)

    // Member 1
    ReferenceDataModule,
    NotificationsModule,
    AuditModule,
    ExchangeRatesModule,
    UploadsModule,
    // Member 2
    AccountsModule,
    // Member 3
    FlightsModule,
    // Member 4
    FlightBookingsModule,
    // Member 5
    HotelsModule,
    // Member 6
    HotelBookingsModule,
    PaymentsModule,
    // Member 7
    ItinerariesModule,
    // Member 8
    BlogModule,
    ModerationModule,
  ],
})
export class AppModule {}
