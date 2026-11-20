// Owner: Member 1. ITN-18. Import ExchangeRatesModule and inject ExchangeRatesService (Member 7).
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppEnv } from '../config/env.validation';
import { ExchangeRatesService } from './exchange-rates.service';
import { FxRatesClient } from './fx-rates.client';
import { ExchangeRate, ExchangeRateSchema } from './schemas/exchange-rate.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: ExchangeRate.name, schema: ExchangeRateSchema }])],
  providers: [
    ExchangeRatesService,
    {
      provide: FxRatesClient,
      inject: [ConfigService],
      useFactory: (config: ConfigService<AppEnv, true>) =>
        new FxRatesClient({
          baseUrl: config.get('FXRATES_API_BASE_URL', { infer: true }),
          apiKey: config.get('FXRATES_API_KEY', { infer: true }),
        }),
    },
  ],
  exports: [MongooseModule, ExchangeRatesService],
})
export class ExchangeRatesModule {}
