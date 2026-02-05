import { cors } from '@elysiajs/cors';
import { env } from '../config/env';

// Restrictive CORS configuration
// Fixes the security issue of allowing all origins (origin: true)
export const corsConfig = cors({
  origin: env.ALLOWED_ORIGINS,
  credentials: true,
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'X-Requested-With',
    'Accept',
    'Origin',
  ],
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  maxAge: 86400, // 24 hours preflight cache
  exposeHeaders: [
    'X-RateLimit-Limit',
    'X-RateLimit-Remaining',
    'X-RateLimit-Reset',
  ],
});

// Helper to validate origin
export function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  return env.ALLOWED_ORIGINS.includes(origin);
}
