import { Elysia, t } from 'elysia';
import { verifyFirebaseToken } from '../../middleware/auth';
import { createErrorResponse, ErrorCodes } from '../../lib/response';
import { logger } from '../../lib/logger';
import { firebaseAuth } from '../../config/firebase';
import {
  createCheckoutSession,
  createManageSession,
  deleteSubscription,
  getSubscriptionDetails,
  handleStripeWebhook,
} from './stripe.controller';

// Stripe webhook handler - MUST be before JSON parsing
// This needs raw body for signature verification
export const stripeWebhook = new Elysia({ name: 'stripe-webhook' })
  // Test endpoint to verify webhook is reachable
  .get('/stripe/webhook', ({ requestId }) => {
    return { message: 'Webhook endpoint is reachable. Use POST for actual webhooks.' };
  })
  .post(
    '/stripe/webhook',
    async ({ request, set, requestId }) => {
      logger.info({ requestId }, 'Webhook POST received');

      const signature = request.headers.get('stripe-signature');

      if (!signature) {
        logger.warn({ requestId }, 'Missing stripe-signature header');
        set.status = 400;
        return { error: 'Missing stripe-signature header' };
      }

      // Get raw body
      const rawBody = await request.text();
      logger.debug({ requestId, bodyLength: rawBody.length }, 'Webhook body received');

      const result = await handleStripeWebhook(rawBody, signature, requestId || 'webhook');
      logger.info({ requestId, status: result.status }, 'Webhook processed');
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Stripe'],
        summary: 'Handle Stripe webhook events',
      },
    }
  );

// Protected Stripe routes - using direct auth check
export const stripeRoutes = new Elysia({ name: 'stripe-routes', prefix: '/stripe' })

  // Get checkout session URL
  .get(
    '/checkout',
    async ({ request, set, requestId }) => {
      const authHeader = request.headers.get('authorization');
      const user = await verifyFirebaseToken(authHeader);

      if (!user) {
        set.status = 401;
        logger.warn({ requestId }, 'Checkout unauthorized');
        return createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', requestId || 'checkout');
      }

      // Fallback origin for development
      const origin = request.headers.get('origin') || request.headers.get('referer')?.replace(/\/$/, '') || 'http://localhost:3000';
      const result = await createCheckoutSession(user, origin, requestId || 'checkout');
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Stripe'],
        summary: 'Create checkout session for subscription',
      },
    }
  )

  // Get billing portal session URL
  .get(
    '/manage',
    async ({ request, set, requestId }) => {
      const authHeader = request.headers.get('authorization');
      const user = await verifyFirebaseToken(authHeader);

      if (!user) {
        set.status = 401;
        logger.warn({ requestId }, 'Manage unauthorized');
        return createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', requestId || 'manage');
      }

      const result = await createManageSession(user, requestId || 'manage');
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Stripe'],
        summary: 'Create billing portal session',
      },
    }
  )

  // Cancel subscription with Firebase Phone Auth verification
  .post(
    '/cancel',
    async ({ request, body, set, requestId }) => {
      const { idToken } = body;
      const MAX_AUTH_AGE_MS = 10 * 60 * 1000; // 10 minutes

      try {
        // Verify the fresh Firebase ID token
        const decodedToken = await firebaseAuth.verifyIdToken(idToken);

        // Check if auth_time is recent (within 10 minutes)
        const authTime = decodedToken.auth_time * 1000; // Convert to ms
        const now = Date.now();

        if (now - authTime > MAX_AUTH_AGE_MS) {
          set.status = 400;
          logger.warn({ requestId, authAge: now - authTime }, 'Phone verification expired');
          return createErrorResponse(
            ErrorCodes.VALIDATION_ERROR,
            'Phone verification expired. Please re-verify your phone number.',
            requestId || 'cancel'
          );
        }

        // Get user from our database
        const authHeader = request.headers.get('authorization');
        const user = await verifyFirebaseToken(authHeader);

        if (!user) {
          set.status = 401;
          logger.warn({ requestId }, 'Cancel unauthorized');
          return createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', requestId || 'cancel');
        }

        // Verify the token belongs to the same user
        if (decodedToken.uid !== user.firebaseUID) {
          set.status = 403;
          logger.warn({ requestId }, 'Token UID mismatch');
          return createErrorResponse(ErrorCodes.FORBIDDEN, 'Invalid verification', requestId || 'cancel');
        }

        logger.info({ requestId, userId: user._id.toString() }, 'Phone verified for cancellation');

        const result = await deleteSubscription(user, requestId || 'cancel');
        set.status = result.status;
        return result.body;
      } catch (error) {
        const err = error as Error;
        logger.error({ requestId, error: err.message }, 'Failed to verify phone for cancellation');
        set.status = 400;
        return createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          'Invalid or expired verification token',
          requestId || 'cancel'
        );
      }
    },
    {
      body: t.Object({
        idToken: t.String({ minLength: 1 }),
      }),
      detail: {
        tags: ['Stripe'],
        summary: 'Cancel subscription (requires recent phone verification)',
      },
    }
  )

  // Get subscription details
  .get(
    '/',
    async ({ request, set, requestId }) => {
      const authHeader = request.headers.get('authorization');
      const user = await verifyFirebaseToken(authHeader);

      if (!user) {
        set.status = 401;
        logger.warn({ requestId }, 'Get subscription unauthorized');
        return createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', requestId || 'details');
      }

      const result = await getSubscriptionDetails(user, requestId || 'details');
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Stripe'],
        summary: 'Get subscription details',
      },
    }
  );
