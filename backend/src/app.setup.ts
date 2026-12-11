// Owner: Member 1. Everything that turns a Nest app into OUR app. Used by main.ts and by the e2e tests
// (test/utils/test-app.ts), so tests exercise exactly what runs in production.
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { mkdirSync } from 'node:fs';
import type { Server } from 'node:http';
import helmet from 'helmet';
import { ACCESS_TOKEN_COOKIE } from './common/constants';
import { validationExceptionFactory } from './common/errors';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppEnv } from './config/env.validation';
import { resolveUploadDir, UPLOADS_URL_PREFIX } from './uploads/uploads.service';

export const API_PREFIX = 'api';
export const SWAGGER_PATH = 'api/docs';
/** Name of the Swagger security scheme; use @ApiCookieAuth(COOKIE_AUTH) on protected controllers. */
export const COOKIE_AUTH = 'cookie';
/**
 * How long the server keeps an idle keep-alive socket open. The Next.js proxy (the /api rewrites) and the
 * server-side fetches reuse sockets for up to 5 s. Node's own server default is also 5 s, so the server could
 * close a socket at the moment a client reuses it, and the client got ECONNRESET ("Failed to proxy ...").
 * The server must always keep idle sockets open longer than its clients do.
 */
export const KEEP_ALIVE_TIMEOUT_MS = 65_000;

export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<AppEnv, true>>(ConfigService);

  const server = app.getHttpServer() as Server;
  server.keepAliveTimeout = KEEP_ALIVE_TIMEOUT_MS;
  // Node requires headersTimeout to be larger than keepAliveTimeout, or it can still cut a reused socket.
  server.headersTimeout = KEEP_ALIVE_TIMEOUT_MS + 1_000;

  app.setGlobalPrefix(API_PREFIX);

  // Security headers. Swagger UI needs inline scripts and styles; everything else is same-origin.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'https:'],
          upgradeInsecureRequests: null, // local development runs on plain http
        },
      },
    }),
  );
  app.use(cookieParser());
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }), credentials: true });

  // GEN-08, A-13: uploaded images are served by URL at /uploads/<file> (outside /api). The frontend runs
  // on another origin, so these files (and only these) may be embedded cross-origin.
  const uploadDir = resolveUploadDir(config.get('UPLOAD_DIR', { infer: true }));
  mkdirSync(uploadDir, { recursive: true });
  app.useStaticAssets(uploadDir, {
    prefix: `${UPLOADS_URL_PREFIX}/`,
    index: false,
    setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  setupSwagger(app);
}

function setupSwagger(app: NestExpressApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Travel Planning & Booking Platform API')
      .setDescription(
        'GIU Software Project I, Milestone 1. Every operation summary starts with its Excel requirement ID. ' +
          'Log in with POST /api/auth/login: the browser then sends the httpOnly session cookie automatically. ' +
          'Errors always use the ApiErrorDto shape; lists use the page/limit/sort envelope.',
      )
      .setVersion('milestone-1')
      .addCookieAuth(ACCESS_TOKEN_COOKIE, { type: 'apiKey', in: 'cookie', name: ACCESS_TOKEN_COOKIE }, COOKIE_AUTH)
      .build(),
  );
  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    customSiteTitle: 'Travel Booking API',
    swaggerOptions: { persistAuthorization: true, withCredentials: true, docExpansion: 'none', filter: true },
  });
  // The API is graded through Swagger. Opening the bare server address or /api (which has no endpoint of its own)
  // sends the browser to Swagger instead of a "Cannot GET" page.
  const http = app.getHttpAdapter().getInstance();
  for (const path of ['/', '/api', '/api/']) {
    http.get(path, (_req: unknown, res: { redirect: (status: number, url: string) => void }) =>
      res.redirect(302, `/${SWAGGER_PATH}`),
    );
  }
}
