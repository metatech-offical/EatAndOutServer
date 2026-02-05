import { Elysia } from 'elysia';
import { createErrorResponse, ErrorCodes } from '../lib/response';

interface RateLimitStore {
  [key: string]: {
    count: number;
    resetTime: number;
  };
}

interface RateLimitOptions {
  windowMs?: number; // Time window in milliseconds
  max?: number; // Max requests per window
  message?: string;
  keyGenerator?: (request: Request) => string;
}

const defaultOptions: Required<RateLimitOptions> = {
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  message: 'Too many requests, please try again later',
  keyGenerator: (request: Request) => {
    // Get client IP from various headers
    const forwarded = request.headers.get('x-forwarded-for');
    const realIp = request.headers.get('x-real-ip');
    const cfIp = request.headers.get('cf-connecting-ip');

    return forwarded?.split(',')[0] || realIp || cfIp || 'unknown';
  },
};

// In-memory rate limit store (for single-instance deployment)
// For production with multiple instances, use Redis
const store: RateLimitStore = {};

// Cleanup old entries periodically
setInterval(() => {
  const now = Date.now();
  for (const key in store) {
    if (store[key].resetTime < now) {
      delete store[key];
    }
  }
}, 60 * 1000); // Cleanup every minute

export function createRateLimiter(options: RateLimitOptions = {}) {
  const config = { ...defaultOptions, ...options };

  return new Elysia({ name: 'rateLimit' })
    .derive(({ request, set }) => {
      // Skip rate limiting for OPTIONS (CORS preflight) requests
      if (request.method === 'OPTIONS') {
        return {
          rateLimitInfo: {
            limit: config.max,
            remaining: config.max,
            resetTime: 0,
          },
        };
      }

      const key = config.keyGenerator(request);
      const now = Date.now();

      // Initialize or reset if window expired
      if (!store[key] || store[key].resetTime < now) {
        store[key] = {
          count: 0,
          resetTime: now + config.windowMs,
        };
      }

      store[key].count++;

      // Set rate limit headers
      const remaining = Math.max(0, config.max - store[key].count);
      const resetTime = Math.ceil((store[key].resetTime - now) / 1000);

      // Check if limit exceeded
      if (store[key].count > config.max) {
        set.status = 429;
        set.headers = {
          ...set.headers,
          'X-RateLimit-Limit': String(config.max),
          'X-RateLimit-Remaining': '0',
          'X-RateLimit-Reset': String(resetTime),
          'Retry-After': String(resetTime),
        };
        throw new Error('Rate limit exceeded');
      }

      return {
        rateLimitInfo: {
          limit: config.max,
          remaining,
          resetTime,
        },
      };
    })
    .onAfterResponse(({ set, rateLimitInfo }) => {
      if (rateLimitInfo) {
        set.headers = {
          ...set.headers,
          'X-RateLimit-Limit': String(rateLimitInfo.limit),
          'X-RateLimit-Remaining': String(rateLimitInfo.remaining),
          'X-RateLimit-Reset': String(rateLimitInfo.resetTime),
        };
      }
    });
}

// Default rate limiter instance
export const rateLimitMiddleware = createRateLimiter();

// Stricter rate limiter for auth endpoints
export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts per 15 minutes
  message: 'Too many authentication attempts, please try again later',
});

// Stricter rate limiter for file uploads
export const uploadRateLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 10, // 10 uploads per minute
  message: 'Too many uploads, please try again later',
});
