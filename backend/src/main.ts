// Owner: Member 1. Entry point: npm run start:dev, then open http://localhost:3000/api/docs
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp, SWAGGER_PATH } from './app.setup';
import { AppEnv } from './config/env.validation';

async function bootstrap(): Promise<void> {
  // rawBody: keeps the exact request bytes in req.rawBody next to the parsed JSON body, so the Stripe
  // webhook (Member 6) can verify the signature on the raw body.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  configureApp(app);
  app.enableShutdownHooks();

  const port = app.get<ConfigService<AppEnv, true>>(ConfigService).get('PORT', { infer: true });
  await app.listen(port);
  Logger.log(`API on http://localhost:${port}/api, Swagger on http://localhost:${port}/${SWAGGER_PATH}`, 'Bootstrap');
}

void bootstrap();
