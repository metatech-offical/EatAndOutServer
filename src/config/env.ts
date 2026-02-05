// Environment configuration - preloaded by Bun
// This ensures env vars are available before any other code runs

const requiredEnvVars = [
  'MONGODB_URI',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'REGULAR_CUSTOMER_PRICE_ID',
  'BUSINESS_OWNER_PRICE_ID',
  'FB_CLIENT_EMAIL',
  'FB_PRIVATE_KEY',
  'FB_PROJECT_ID',
] as const;

// Optional env vars for documentation purposes
// PORT, NODE_ENV, ALLOWED_ORIGINS, LOG_LEVEL

export interface EnvConfig {
  PORT: number;
  NODE_ENV: 'development' | 'production' | 'test';
  MONGODB_URI: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  REGULAR_CUSTOMER_PRICE_ID: string;
  BUSINESS_OWNER_PRICE_ID: string;
  FB_CLIENT_EMAIL: string;
  FB_PRIVATE_KEY: string;
  FB_PROJECT_ID: string;
  ALLOWED_ORIGINS: string[];
  LOG_LEVEL: 'debug' | 'info' | 'warn' | 'error';
}

function validateEnv(): EnvConfig {
  const missing: string[] = [];

  for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
      missing.push(envVar);
    }
  }

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  const allowedOriginsRaw = process.env.ALLOWED_ORIGINS || '';
  const allowedOrigins = allowedOriginsRaw
    ? allowedOriginsRaw.split(',').map(o => o.trim())
    : ['http://localhost:3000', 'http://localhost:5173'];

  return {
    PORT: parseInt(String(process.env.PORT || '8080'), 10),
    NODE_ENV: (process.env.NODE_ENV as EnvConfig['NODE_ENV']) || 'development',
    MONGODB_URI: process.env.MONGODB_URI!,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY!,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET!,
    REGULAR_CUSTOMER_PRICE_ID: process.env.REGULAR_CUSTOMER_PRICE_ID!,
    BUSINESS_OWNER_PRICE_ID: process.env.BUSINESS_OWNER_PRICE_ID!,
    FB_CLIENT_EMAIL: process.env.FB_CLIENT_EMAIL!,
    FB_PRIVATE_KEY: process.env.FB_PRIVATE_KEY!,
    FB_PROJECT_ID: process.env.FB_PROJECT_ID!,
    ALLOWED_ORIGINS: allowedOrigins,
    LOG_LEVEL: (process.env.LOG_LEVEL as EnvConfig['LOG_LEVEL']) || 'info',
  };
}

export const env = validateEnv();
