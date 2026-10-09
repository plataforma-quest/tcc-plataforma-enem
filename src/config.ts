import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

dotenv.config();

const schema = z.object({
  DATABASE_URL: z.string().url(),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3333),
  APP_ORIGIN: z.string().url().default('http://localhost:3333'),
  SESSION_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  MEDIA_DIR: z.string().default('./storage/media'),
});

export type AppConfig = {
  databaseUrl: string; production: boolean; port: number; origin: string;
  sessionDays: number; mediaDir: string;
};

export function loadConfig(): AppConfig {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration: ${parsed.error.issues.map(i => i.path.join('.')).join(', ')}`);
  }
  const env = parsed.data;
  const origin = new URL(env.APP_ORIGIN);
  if (env.NODE_ENV === 'production' && origin.protocol !== 'https:') {
    throw new Error('APP_ORIGIN must use HTTPS in production');
  }
  return {
    databaseUrl: env.DATABASE_URL, production: env.NODE_ENV === 'production',
    port: env.PORT, origin: origin.origin, sessionDays: env.SESSION_DAYS,
    mediaDir: path.resolve(env.MEDIA_DIR),
  };
}
