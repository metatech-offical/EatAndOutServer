import { Elysia } from 'elysia';
import { firebaseAuth } from '../config/firebase';
import { UserModel } from '../shared/models';
import { createErrorResponse, ErrorCodes } from '../lib/response';
import { logger } from '../lib/logger';
import type { AuthenticatedUser } from '../shared/types';

// Firebase token verification middleware
export const authMiddleware = new Elysia({ name: 'auth' })
  .derive(async ({ request, set }) => {
    const authHeader = request.headers.get('authorization');

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      logger.warn('No authorization header');
      return { user: null as AuthenticatedUser | null, authError: 'Unauthorized' };
    }

    const idToken = authHeader.split('Bearer ')[1];

    if (!idToken) {
      logger.warn('No ID token in header');
      return { user: null as AuthenticatedUser | null, authError: 'Unauthorized' };
    }

    try {
      // Verify the Firebase ID token
      const decodedToken = await firebaseAuth.verifyIdToken(idToken);
      const userRecord = await firebaseAuth.getUser(decodedToken.uid);

      logger.debug({ email: userRecord.email, uid: decodedToken.uid }, 'Token verified');

      // Find the user in our database
      const user = await UserModel.findOne(
        { email: userRecord.email },
        { __v: 0 }
      ).lean();

      if (!user) {
        logger.warn({ email: userRecord.email }, 'User not found in database');
        return { user: null as AuthenticatedUser | null, authError: 'User not found in database. Please complete signup first.' };
      }

      logger.debug({ userId: user._id }, 'User authenticated');

      return {
        user: user as AuthenticatedUser,
        authError: null as string | null,
      };
    } catch (error) {
      if (error instanceof Error) {
        logger.error({ error: error.message }, 'Auth error');
      }
      return { user: null as AuthenticatedUser | null, authError: 'Unauthorized' };
    }
  })
  .onBeforeHandle(({ user, authError, set }) => {
    if (authError || !user) {
      set.status = authError?.includes('User not found') ? 403 : 401;
      return createErrorResponse(
        authError?.includes('User not found') ? ErrorCodes.FORBIDDEN : ErrorCodes.UNAUTHORIZED,
        authError || 'Unauthorized',
        'auth'
      );
    }
  });

// Helper function to verify token (for use in specific routes)
export async function verifyFirebaseToken(
  authHeader: string | null
): Promise<AuthenticatedUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const idToken = authHeader.split('Bearer ')[1];
  if (!idToken) {
    return null;
  }

  try {
    const decodedToken = await firebaseAuth.verifyIdToken(idToken);
    const userRecord = await firebaseAuth.getUser(decodedToken.uid);

    const user = await UserModel.findOne(
      { email: userRecord.email },
      { __v: 0 }
    );

    return user as AuthenticatedUser | null;
  } catch {
    return null;
  }
}
