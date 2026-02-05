import { Elysia } from 'elysia';
import { createErrorResponse, ErrorCodes } from '../lib/response';
import type { AuthenticatedUser } from '../shared/types';

// Subscription check middleware
// Must be used after authMiddleware
export const subscriptionMiddleware = new Elysia({ name: 'subscription' })
  .derive(({ user }) => {
    // Type guard - user should be set by authMiddleware
    const authenticatedUser = user as AuthenticatedUser | undefined;

    if (!authenticatedUser) {
      return { subscriptionError: 'User not found' };
    }

    if (!authenticatedUser.subscription?.active) {
      return { subscriptionError: 'Subscription not active' };
    }

    return { subscriptionError: null as string | null };
  })
  .onBeforeHandle(({ subscriptionError, set }) => {
    if (subscriptionError) {
      set.status = 403;
      return createErrorResponse(
        ErrorCodes.SUBSCRIPTION_INACTIVE,
        subscriptionError,
        'subscription'
      );
    }
  });

// Helper function to check subscription status
export function hasActiveSubscription(user: AuthenticatedUser | undefined): boolean {
  return !!user?.subscription?.active;
}

// Helper function to check if user is business owner with active subscription
export function isActiveBusinessOwner(user: AuthenticatedUser | undefined): boolean {
  return !!user?.isBusinessOwner && !!user?.subscription?.active;
}
