import { Elysia, t } from 'elysia';
import { verifyFirebaseToken } from '../../middleware/auth';
import { createErrorResponse, ErrorCodes } from '../../lib/response';
import {
  createBooking,
  verifyQRCode,
  getUserBookings,
  getUserBooking,
} from './booking.controller';

const guestsSchema = t.Object({
  adults: t.Number({ minimum: 1 }),
  children: t.Number({ minimum: 0 }),
});

// Helper to check auth and subscription
async function checkAuthAndSubscription(request: Request, set: any) {
  const authHeader = request.headers.get('authorization');
  const user = await verifyFirebaseToken(authHeader);

  if (!user) {
    set.status = 401;
    return { error: createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Unauthorized', 'booking') };
  }

  if (!user.subscription?.active) {
    set.status = 403;
    return { error: createErrorResponse(ErrorCodes.SUBSCRIPTION_INACTIVE, 'Subscription not active', 'booking') };
  }

  return { user };
}

export const bookingRoutes = new Elysia({ prefix: '/booking' })
  // Create booking
  .post(
    '/',
    async ({ request, body, set }) => {
      const auth = await checkAuthAndSubscription(request, set);
      if ('error' in auth) return auth.error;

      const result = await createBooking(auth.user, body, 'booking');
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        branchId: t.String(),
        date: t.String(),
        guests: guestsSchema,
        time: t.String(),
      }),
      detail: {
        tags: ['Booking'],
        summary: 'Create a new booking',
      },
    }
  )

  // Verify QR code
  .post(
    '/verify',
    async ({ request, body, set }) => {
      const auth = await checkAuthAndSubscription(request, set);
      if ('error' in auth) return auth.error;

      const result = await verifyQRCode(auth.user, body.qrCode, 'booking');
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        qrCode: t.String(),
      }),
      detail: {
        tags: ['Booking'],
        summary: 'Verify booking QR code',
      },
    }
  )

  // Get all bookings for current user
  .get(
    '/',
    async ({ request, set }) => {
      const auth = await checkAuthAndSubscription(request, set);
      if ('error' in auth) return auth.error;

      const result = await getUserBookings(auth.user, 'booking');
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Booking'],
        summary: 'Get all bookings for current user',
      },
    }
  )

  // Get single booking
  .get(
    '/:bookingId',
    async ({ request, params, set }) => {
      const auth = await checkAuthAndSubscription(request, set);
      if ('error' in auth) return auth.error;

      const result = await getUserBooking(auth.user, params.bookingId, 'booking');
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        bookingId: t.String(),
      }),
      detail: {
        tags: ['Booking'],
        summary: 'Get booking by ID',
      },
    }
  );
