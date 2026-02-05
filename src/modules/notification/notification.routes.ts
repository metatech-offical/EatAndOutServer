import { Elysia, t } from 'elysia';
import { verifyFirebaseToken } from '../../middleware';
import { createErrorResponse, ErrorCodes } from '../../lib/response';
import {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
} from './notification.controller';

// Helper to verify auth inline
async function verifyAuth(authHeader: string | null, requestId: string) {
  const user = await verifyFirebaseToken(authHeader);

  if (!user) {
    return {
      error: {
        status: 401,
        body: createErrorResponse(ErrorCodes.UNAUTHORIZED, 'Authentication required', requestId),
      },
      user: null,
    };
  }

  return { error: null, user };
}

export const notificationRoutes = new Elysia({ prefix: '/notification' })
  // Get all notifications
  .get(
    '/',
    async ({ request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuth(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getNotifications(user!, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Notification'],
        summary: 'Get all notifications for the authenticated user',
      },
    }
  )

  // Get unread count
  .get(
    '/unread-count',
    async ({ request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuth(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await getUnreadCount(user!, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Notification'],
        summary: 'Get unread notification count',
      },
    }
  )

  // Mark single notification as read
  .patch(
    '/:id/read',
    async ({ request, params, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuth(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await markAsRead(user!, params.id, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        id: t.String(),
      }),
      detail: {
        tags: ['Notification'],
        summary: 'Mark a notification as read',
      },
    }
  )

  // Mark all notifications as read
  .patch(
    '/read-all',
    async ({ request, requestId, set }) => {
      const authHeader = request.headers.get('authorization');
      const { error, user } = await verifyAuth(authHeader, requestId);
      if (error) {
        set.status = error.status;
        return error.body;
      }
      const result = await markAllAsRead(user!, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      detail: {
        tags: ['Notification'],
        summary: 'Mark all notifications as read',
      },
    }
  );
