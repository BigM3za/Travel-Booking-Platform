// Owner: Member 1. Registers this module's schemas; add controllers and services here.
// Exporting MongooseModule lets other modules inject these models (see docs/data-model.md, section 5).
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExchangeRate, ExchangeRateSchema } from './schemas/exchange-rate.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ExchangeRate.name, schema: ExchangeRateSchema },
    ]),
  ],
  exports: [MongooseModule],
})
export class ExchangeRatesModule {}
