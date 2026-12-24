import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().optional(),
  API_PORT: z.coerce.number().int().positive().default(5000),
  API_BASE_URL: z.string().optional(),
  API_URL: z.string().default('http://localhost:5000'),
  MONGODB_URI: z.string().default('mongodb://localhost:27017/hisabsetu'),
  JWT_ACCESS_SECRET: z.string().min(16).default('dev-hisabsetu-access-secret-key-32chars'),
  JWT_REFRESH_SECRET: z.string().min(16).default('dev-hisabsetu-refresh-secret-key-32chars'),
  OTP_HMAC_SECRET: z.string().min(16).optional(),
  JWT_ISSUER: z.string().default('hisabsetu-api'),
  JWT_AUDIENCE: z.string().default('hisabsetu-clients'),
  ACCESS_TOKEN_EXPIRES_IN: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRES_IN: z.string().optional(),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  BREVO_API_KEY: z.string().optional().default(''),
  BREVO_SENDER_EMAIL: z.string().email().default('noreply@hisabsetu.app'),
  BREVO_SENDER_NAME: z.string().default('HisabSetu'),
  WEB_APP_URL: z.string().optional(),
  WEB_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  COOKIE_DOMAIN: z.string().optional().default(''),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./uploads'),
  BACKUP_ENCRYPTION_KEY: z.string().optional().default(''),
  STORAGE_BUCKET: z.string().optional().default(''),
  STORAGE_REGION: z.string().optional().default(''),
  STORAGE_ENDPOINT: z.string().optional().default(''),
  STORAGE_ACCESS_KEY: z.string().optional().default(''),
  STORAGE_SECRET_KEY: z.string().optional().default(''),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

const raw = parsed.data;

if (
  raw.NODE_ENV === 'production' &&
  (raw.JWT_ACCESS_SECRET.startsWith('dev-') || raw.JWT_REFRESH_SECRET.startsWith('dev-'))
) {
  throw new Error('Production JWT secrets must be explicitly configured via environment variables');
}

const firstCorsOrigin = raw.CORS_ORIGIN.split(',')[0]?.trim().replace(/\/+$/, '');
const explicitWebUrl = raw.WEB_APP_URL?.trim() || process.env.WEB_URL?.trim();

export const env = {
  ...raw,
  OTP_HMAC_SECRET: raw.OTP_HMAC_SECRET ?? raw.JWT_ACCESS_SECRET,
  API_PORT: raw.PORT ?? raw.API_PORT,
  API_URL: raw.API_BASE_URL ?? raw.API_URL,
  WEB_URL: explicitWebUrl || firstCorsOrigin || raw.WEB_URL,
  JWT_ACCESS_EXPIRES_IN: raw.ACCESS_TOKEN_EXPIRES_IN ?? raw.JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN: raw.REFRESH_TOKEN_EXPIRES_IN ?? raw.JWT_REFRESH_EXPIRES_IN,
};
