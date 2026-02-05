import { Elysia } from 'elysia';
import { cors } from '@elysiajs/cors';
import { swagger } from '@elysiajs/swagger';
import { env } from './config';
import { logger, createRequestLogger } from './lib/logger';
import { createSuccessResponse, createErrorResponse, ErrorCodes } from './lib/response';
console.log("running");

// Generate ETag from response data, ignoring volatile fields
function generateETag(data: unknown): string {
  try {
    // Stringify with replacer to remove volatile fields
    const str = JSON.stringify(data, (key, value) => {
      if (key === 'timestamp' || key === 'requestId' || key === 'meta') return undefined;
      return value;
    }) || '{}';

    // Simple hash
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return `"${Math.abs(hash).toString(36)}"`;
  } catch {
    // Fallback to timestamp-based ETag if JSON fails
    return `"${Date.now().toString(36)}"`;
  }
}

// Import route modules
import { userRoutes } from './modules/user';
import { businessRoutes } from './modules/business';
import { bookingRoutes } from './modules/booking';
import { stripeRoutes, stripeWebhook } from './modules/stripe';
import { firebaseRoutes } from './modules/firebase';
import { notificationRoutes } from './modules/notification';

// Scalable request ID generator using crypto
// Format: timestamp(6) + random(4) = 10 chars, URL-safe, sortable
function generateRequestId(): string {
  const timestamp = Date.now().toString(36).slice(-6);
  const random = crypto.randomUUID().slice(0, 4);
  return `${timestamp}${random}`;
}

// Request timing store - keyed by requestId for reliable lookup
const requestTimingStore = new Map<string, { start: number; method: string; url: string }>();

// Create the Elysia app
export const app = new Elysia({ name: 'app' })
  // Derive requestId first - this will be available to all hooks
  .derive(({ request }) => {
    const requestId = generateRequestId();
    const start = Date.now();

    // Store timing info keyed by requestId
    requestTimingStore.set(requestId, {
      start,
      method: request.method,
      url: request.url,
    });

    // Log incoming request
    logger.logRequest(request.method, request.url, requestId);

    return {
      requestId,
      log: createRequestLogger(requestId),
    };
  })
  // Combined response logging and ETag caching middleware
  .onAfterHandle(({ request, set, response, requestId }) => {
    // Log response using requestId from derive
    const timing = requestTimingStore.get(requestId);
    if (timing) {
      const duration = Date.now() - timing.start;
      const status = (set.status as number) || 200;
      logger.logResponse(timing.method, timing.url, status, duration, requestId);
      requestTimingStore.delete(requestId);
    }

    // Only apply ETag/caching for GET requests
    if (request.method !== 'GET') return response;

    // Skip caching for auth-related endpoints
    const path = new URL(request.url).pathname;
    if (path.includes('/user/') || path.includes('/booking/') || path.includes('/stripe/')) {
      set.headers['Cache-Control'] = 'no-store, no-cache';
      return response;
    }

    // Generate ETag for cacheable responses
    const etag = generateETag(response);
    const ifNoneMatch = request.headers.get('if-none-match');

    // Check If-None-Match header for 304
    if (ifNoneMatch && ifNoneMatch === etag) {
      set.status = 304;
      set.headers['ETag'] = etag;
      set.headers['Cache-Control'] = 'public, max-age=60';
      return ''; // Empty body for 304
    }

    // Set cache headers for new responses
    set.headers['ETag'] = etag;
    set.headers['Cache-Control'] = 'public, max-age=60, stale-while-revalidate=30';

    return response;
  })

  // CORS configuration - RESTRICTIVE (fixes security issue)
  .use(
    cors({
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin'],
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      maxAge: 86400, // Cache preflight for 24 hours
      preflight: true, // Automatically handle OPTIONS requests
      exposeHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
    })
  )

  // Swagger documentation
  .use(
    swagger({
      documentation: {
        info: {
          title: 'EatInOut API',
          version: '2.0.0',
          description: 'Restaurant booking platform API',
        },
        tags: [
          { name: 'User', description: 'User authentication and profile' },
          { name: 'Business', description: 'Restaurant business operations' },
          { name: 'Booking', description: 'Booking management' },
          { name: 'Stripe', description: 'Payment and subscription' },
          { name: 'Firebase', description: 'File storage' },
          { name: 'Notification', description: 'User notifications' },
        ],
      },
    })
  )

  // Global error handler
  .onError(({ error, request, set, requestId: derivedRequestId }) => {
    // Use requestId from derive context, or generate a new one for errors
    const requestId = derivedRequestId || 'unknown';

    // Handle NOT_FOUND errors (404)
    if (error.message === 'NOT_FOUND' || (error as any).code === 'NOT_FOUND') {
      set.status = 404;
      logger.warn(`[${requestId}] Not Found: ${new URL(request.url).pathname}`);
      return createErrorResponse(
        ErrorCodes.NOT_FOUND,
        'Resource not found',
        requestId
      );
    }

    // Handle Unauthorized
    if (error.message === 'Unauthorized') {
      set.status = 401;
      logger.warn(`[${requestId}] Unauthorized access attempt`);
      return createErrorResponse(
        ErrorCodes.UNAUTHORIZED,
        'Unauthorized',
        requestId
      );
    }

    // Handle Forbidden
    if (error.message === 'Forbidden') {
      set.status = 403;
      logger.warn(`[${requestId}] Forbidden access attempt`);
      return createErrorResponse(
        ErrorCodes.FORBIDDEN,
        'Forbidden',
        requestId
      );
    }

    // Handle validation errors
    if ((error as any).type === 'validation') {
      set.status = 400;
      logger.warn(`[${requestId}] Validation error: ${error.message}`);
      return createErrorResponse(
        ErrorCodes.VALIDATION_ERROR,
        error.message,
        requestId
      );
    }

    // Log and return internal error
    logger.error(`[${requestId}] Internal error: ${error.message}`);
    set.status = 500;
    return createErrorResponse(
      ErrorCodes.INTERNAL_ERROR,
      env.NODE_ENV === 'production'
        ? 'Internal server error'
        : error.message,
      requestId
    );
  })

  // Health check endpoint
  .get('/', ({ requestId }) => {
    return createSuccessResponse({ message: 'Hello EatInOut!' }, requestId);
  })

  .get('/health', ({ requestId }) => {
    return createSuccessResponse(
      {
        status: 'healthy',
        timestamp: new Date().toISOString(),
        version: '2.0.0',
      },
      requestId
    );
  })

  // Stripe webhook (must be before JSON parsing)
  .use(stripeWebhook)

  // API routes
  .group('/api', (app) =>
    app
      .use(userRoutes)
      .use(businessRoutes)
      .use(bookingRoutes)
      .use(stripeRoutes)
      .use(firebaseRoutes)
      .use(notificationRoutes)
  );

export type App = typeof app;
