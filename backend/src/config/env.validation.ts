// Owner: Member 1. Validates backend/.env (or the process environment) once at startup.
// Error messages name the variable, never its value. Members add their own variables here through a
// small PR to Member 1, and make them required once their feature needs them.

export type NodeEnv = 'development' | 'production' | 'test';

export interface AppEnv {
  NODE_ENV: NodeEnv;
  PORT: number;
  /** Origins allowed to call the API with cookies (CORS with credentials). */
  CORS_ORIGINS: string[];
  MONGODB_URI: string;
  MONGODB_DB_NAME: string;
  // Optional until their owners' features need them.
  JWT_ACCESS_SECRET?: string; // Member 2
  JWT_REFRESH_SECRET?: string; // Member 2
  STRIPE_SECRET_KEY?: string; // Member 6
  STRIPE_WEBHOOK_SECRET?: string; // Member 6
  FXRATES_API_KEY?: string; // Member 1, Phase 3
  FXRATES_API_BASE_URL: string;
  /** Where uploaded images are stored (GEN-08, A-13); relative paths are resolved from backend/. */
  UPLOAD_DIR: string;
}

const NODE_ENVS: NodeEnv[] = ['development', 'production', 'test'];

function optionalString(raw: Record<string, unknown>, key: string): string | undefined {
  const value = raw[key];
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text === '' ? undefined : text;
}

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const problems: string[] = [];

  const nodeEnv = (optionalString(raw, 'NODE_ENV') ?? 'development') as NodeEnv;
  if (!NODE_ENVS.includes(nodeEnv)) problems.push(`NODE_ENV must be one of ${NODE_ENVS.join(', ')}`);

  const portText = optionalString(raw, 'PORT') ?? '3000';
  const port = Number(portText);
  if (!Number.isInteger(port) || port < 1 || port > 65535) problems.push('PORT must be a whole number from 1 to 65535');

  const mongoUri = optionalString(raw, 'MONGODB_URI');
  if (!mongoUri) {
    problems.push('MONGODB_URI is required (ask the Team Leader for the Atlas connection string)');
  } else if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    problems.push('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }

  const corsOrigins = (optionalString(raw, 'CORS_ORIGINS') ?? 'http://localhost:3001')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);

  const accessSecret = optionalString(raw, 'JWT_ACCESS_SECRET');
  const refreshSecret = optionalString(raw, 'JWT_REFRESH_SECRET');
  if (!accessSecret || Buffer.byteLength(accessSecret) < 32) problems.push('JWT_ACCESS_SECRET must contain at least 32 bytes');
  if (!refreshSecret || Buffer.byteLength(refreshSecret) < 32) problems.push('JWT_REFRESH_SECRET must contain at least 32 bytes');
  if (accessSecret && accessSecret === refreshSecret) problems.push('JWT secrets must be distinct');

  if (problems.length > 0) {
    throw new Error(`Invalid environment configuration (backend/.env):\n - ${problems.join('\n - ')}`);
  }

  return {
    NODE_ENV: nodeEnv,
    PORT: port,
    CORS_ORIGINS: corsOrigins,
    MONGODB_URI: mongoUri!,
    MONGODB_DB_NAME: optionalString(raw, 'MONGODB_DB_NAME') ?? 'travel_booking',
    JWT_ACCESS_SECRET: optionalString(raw, 'JWT_ACCESS_SECRET'),
    JWT_REFRESH_SECRET: optionalString(raw, 'JWT_REFRESH_SECRET'),
    STRIPE_SECRET_KEY: optionalString(raw, 'STRIPE_SECRET_KEY'),
    STRIPE_WEBHOOK_SECRET: optionalString(raw, 'STRIPE_WEBHOOK_SECRET'),
    FXRATES_API_KEY: optionalString(raw, 'FXRATES_API_KEY'),
    FXRATES_API_BASE_URL: optionalString(raw, 'FXRATES_API_BASE_URL') ?? 'https://api.fxratesapi.com',
    UPLOAD_DIR: optionalString(raw, 'UPLOAD_DIR') ?? 'uploads',
  };
}
