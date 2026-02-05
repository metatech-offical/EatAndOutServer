import { Elysia, t } from 'elysia';
import { verifyFirebaseToken } from '../../middleware';
import { createErrorResponse, ErrorCodes } from '../../lib/response';
import { uploadFile, deleteFile } from './storage.controller';
import { logger } from '../../lib/logger';

// Rate limit store for uploads
const uploadRateLimitStore = new Map<string, { count: number; resetTime: number }>();

export const firebaseRoutes = new Elysia({ prefix: '/fb' })
  // Upload file with inline auth
  .post(
    '/',
    async ({ body, request, requestId, set }) => {
      // Rate limiting check
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0] ||
                       request.headers.get('x-real-ip') ||
                       'unknown';
      const now = Date.now();
      const windowMs = 60 * 1000; // 1 minute
      const maxUploads = 10;

      if (!uploadRateLimitStore.has(clientIp) || uploadRateLimitStore.get(clientIp)!.resetTime < now) {
        uploadRateLimitStore.set(clientIp, { count: 0, resetTime: now + windowMs });
      }

      const rateLimit = uploadRateLimitStore.get(clientIp)!;
      rateLimit.count++;

      if (rateLimit.count > maxUploads) {
        set.status = 429;
        return createErrorResponse(
          ErrorCodes.RATE_LIMIT_EXCEEDED,
          'Too many uploads, please try again later',
          requestId
        );
      }

      // Auth check - verify token inline
      const authHeader = request.headers.get('authorization');
      logger.debug({ hasAuthHeader: !!authHeader }, 'Checking auth for file upload');

      const user = await verifyFirebaseToken(authHeader);

      if (!user) {
        logger.warn({ requestId }, 'File upload unauthorized - no valid user');
        set.status = 401;
        return createErrorResponse(
          ErrorCodes.UNAUTHORIZED,
          'Authentication required',
          requestId
        );
      }

      logger.debug({ userId: user._id, fullName: user.fullName }, 'User authenticated for upload');

      const result = await uploadFile(user, body.file, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      body: t.Object({
        file: t.File({
          maxSize: 5 * 1024 * 1024, // 5MB
        }),
      }),
      detail: {
        tags: ['Firebase'],
        summary: 'Upload file to Firebase Storage',
      },
    }
  )

  // Delete file with inline auth
  .delete(
    '/:filename',
    async ({ params, request, requestId, set }) => {
      // Auth check
      const authHeader = request.headers.get('authorization');
      const user = await verifyFirebaseToken(authHeader);

      if (!user) {
        set.status = 401;
        return createErrorResponse(
          ErrorCodes.UNAUTHORIZED,
          'Authentication required',
          requestId
        );
      }

      const result = await deleteFile(params.filename, requestId);
      set.status = result.status;
      return result.body;
    },
    {
      params: t.Object({
        filename: t.String(),
      }),
      detail: {
        tags: ['Firebase'],
        summary: 'Delete file from Firebase Storage',
      },
    }
  );
