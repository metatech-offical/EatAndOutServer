import { UserModel, SubscriptionModel } from '../shared/models';
import { logger } from '../lib/logger';

// Check and expire subscriptions every hour
const CRON_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Check for expired subscriptions and update user status
 */
async function checkExpiredSubscriptions() {
  const now = new Date();

  try {
    // Find all active subscriptions that have expired
    const expiredSubscriptions = await SubscriptionModel.find({
      status: 'active',
      endDate: { $lt: now },
    });

    if (expiredSubscriptions.length === 0) {
      logger.debug('No expired subscriptions found');
      return;
    }

    logger.info({ count: expiredSubscriptions.length }, 'Processing expired subscriptions');

    for (const subscription of expiredSubscriptions) {
      try {
        // Update subscription status to expired
        subscription.status = 'expired';
        await subscription.save();

        // Update user subscription status
        await UserModel.findByIdAndUpdate(subscription.user, {
          'subscription.active': false,
        });

        logger.info({
          subscriptionId: subscription._id,
          userId: subscription.user,
          endDate: subscription.endDate,
        }, 'Subscription expired');
      } catch (error) {
        logger.error({
          subscriptionId: subscription._id,
          error,
        }, 'Failed to expire subscription');
      }
    }

    logger.info({ processed: expiredSubscriptions.length }, 'Finished processing expired subscriptions');
  } catch (error) {
    logger.error({ error }, 'Error checking expired subscriptions');
  }
}

/**
 * Check for subscriptions expiring soon (within 3 days) for notifications
 */
async function checkExpiringSubscriptions() {
  const now = new Date();
  const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  try {
    const expiringSubscriptions = await SubscriptionModel.find({
      status: 'active',
      endDate: { $gt: now, $lt: threeDaysFromNow },
      cancelAtPeriodEnd: true, // Only notify if not auto-renewing
    }).populate('user', 'email fullName');

    if (expiringSubscriptions.length > 0) {
      logger.info({
        count: expiringSubscriptions.length,
        subscriptions: expiringSubscriptions.map(s => ({
          userId: s.user,
          endDate: s.endDate,
        })),
      }, 'Subscriptions expiring within 3 days');

      // TODO: Send email notifications to users
      // This can be integrated with an email service like SendGrid, AWS SES, etc.
    }
  } catch (error) {
    logger.error({ error }, 'Error checking expiring subscriptions');
  }
}

/**
 * Start the subscription cron job
 */
export function startSubscriptionCron() {
  logger.info({ interval: `${CRON_INTERVAL_MS / 1000 / 60} minutes` }, 'Starting subscription cron job');

  // Run immediately on startup
  checkExpiredSubscriptions();
  checkExpiringSubscriptions();

  // Then run on interval
  setInterval(() => {
    checkExpiredSubscriptions();
    checkExpiringSubscriptions();
  }, CRON_INTERVAL_MS);
}

/**
 * Manually trigger subscription expiration check (for testing)
 */
export async function runSubscriptionExpirationCheck() {
  await checkExpiredSubscriptions();
  return { message: 'Subscription expiration check completed' };
}
