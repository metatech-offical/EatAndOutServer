import Stripe from 'stripe';
import { stripe, PRICE_IDS } from '../../config/stripe';
import { env } from '../../config/env';
import { UserModel, SubscriptionModel } from '../../shared/models';
import {
  createSuccessResponse,
  createErrorResponse,
  ErrorCodes,
} from '../../lib/response';
import type { AuthenticatedUser, SubscriptionPlan, SubscriptionStatus } from '../../shared/types';
import { logger } from '../../lib/logger';

// Get or create Stripe customer
async function getOrCreateStripeCustomer(email: string) {
  const customers = await stripe.customers.list({
    email,
    expand: ['data.subscriptions'],
  });

  if (customers.data.length === 0) {
    return await stripe.customers.create({
      email,
      name: email,
      expand: ['subscriptions'],
    });
  }

  return customers.data[0];
}

// Create checkout session
export async function createCheckoutSession(
  user: AuthenticatedUser,
  origin: string,
  requestId: string
) {
  try {
    // Check if user already has an active subscription
    const existingSubscription = await SubscriptionModel.findOne({
      user: user._id,
      status: 'active',
      endDate: { $gt: new Date() },
    });

    if (existingSubscription) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.ALREADY_EXISTS,
          'You already have an active subscription',
          requestId
        ),
      };
    }

    const customer = await getOrCreateStripeCustomer(user.email);

    if (!customer) {
      return {
        status: 500,
        body: createErrorResponse(
          ErrorCodes.EXTERNAL_SERVICE_ERROR,
          'Customer not found',
          requestId
        ),
      };
    }

    // Store stripeCustomerId on user if not already set
    if (!user.stripeCustomerId) {
      await UserModel.findByIdAndUpdate(user._id.toString(), {
        stripeCustomerId: customer.id,
      });
    }

    const priceId = user.isBusinessOwner
      ? PRICE_IDS.BUSINESS_OWNER
      : PRICE_IDS.REGULAR_CUSTOMER;

    const checkoutSession = await stripe.checkout.sessions.create({
      customer: customer.id,
      payment_method_types: ['card'],
      line_items: [
        {
          price: priceId,
          quantity: 1,
        },
      ],
      mode: 'subscription',
      success_url: `${origin}/subscribe?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/subscribe?success=false`,
      metadata: {
        userId: user._id.toString(),
        plan: user.isBusinessOwner ? 'business' : 'regular',
      },
    });

    logger.info({
      checkoutSessionId: checkoutSession.id,
      checkoutUrl: checkoutSession.url,
      customerId: customer.id,
      priceId,
    }, 'Checkout session created');

    if (!checkoutSession.url) {
      logger.error({ checkoutSession }, 'Checkout session URL is null');
      return {
        status: 500,
        body: createErrorResponse(
          ErrorCodes.EXTERNAL_SERVICE_ERROR,
          'Checkout session URL not available',
          requestId
        ),
      };
    }

    return {
      status: 200,
      body: createSuccessResponse({ session: checkoutSession.url }, requestId),
    };
  } catch (error) {
    // Properly capture Stripe error details
    const stripeError = error as Stripe.errors.StripeError;
    logger.error({
      message: stripeError.message,
      type: stripeError.type,
      code: stripeError.code,
      param: stripeError.param,
      statusCode: stripeError.statusCode,
    }, 'Failed to create checkout session');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        stripeError.message || 'Failed to create checkout session',
        requestId
      ),
    };
  }
}

// Create billing portal session
export async function createManageSession(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    const customer = await getOrCreateStripeCustomer(user.email);

    if (!customer) {
      return {
        status: 500,
        body: createErrorResponse(
          ErrorCodes.EXTERNAL_SERVICE_ERROR,
          'Customer not found',
          requestId
        ),
      };
    }

    const manageSession = await stripe.billingPortal.sessions.create({
      customer: customer.id,
    });

    return {
      status: 200,
      body: createSuccessResponse({ session: manageSession.url }, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to create manage session');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        'Failed to create manage session',
        requestId
      ),
    };
  }
}

// Cancel subscription
export async function deleteSubscription(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    const customer = await getOrCreateStripeCustomer(user.email);

    if (!customer) {
      return {
        status: 500,
        body: createErrorResponse(
          ErrorCodes.EXTERNAL_SERVICE_ERROR,
          'Customer not found',
          requestId
        ),
      };
    }

    if (!customer.subscriptions || customer.subscriptions.data.length === 0) {
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'No subscriptions found',
          requestId
        ),
      };
    }

    const subscription = customer.subscriptions.data[0];

    // Cancel immediately instead of at period end
    const canceledSubscription = await stripe.subscriptions.cancel(subscription.id);

    // Update local subscription record
    await SubscriptionModel.findOneAndUpdate(
      { stripeSubscriptionId: subscription.id },
      {
        status: 'canceled',
        cancelAtPeriodEnd: false,
        canceledAt: new Date(),
      }
    );

    // Update user's subscription status immediately
    await UserModel.findByIdAndUpdate(user._id.toString(), {
      'subscription.active': false,
      'subscription.endDate': new Date(),
    });

    logger.info({
      userId: user._id.toString(),
      subscriptionId: subscription.id,
    }, 'Subscription cancelled successfully');

    return {
      status: 200,
      body: createSuccessResponse({
        message: 'Subscription cancelled successfully',
        canceledSubscription
      }, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to cancel subscription');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        'Failed to cancel subscription',
        requestId
      ),
    };
  }
}

// Get subscription details
export async function getSubscriptionDetails(
  user: AuthenticatedUser,
  requestId: string
) {
  try {
    // First check our database for subscription
    const dbSubscription = await SubscriptionModel.findOne({
      user: user._id,
      status: { $in: ['active', 'trialing'] },
    }).sort({ createdAt: -1 });

    if (dbSubscription) {
      const currentDate = new Date();
      const endDate = new Date(dbSubscription.endDate);
      const timeDifference = endDate.getTime() - currentDate.getTime();
      const daysLeft = Math.ceil(timeDifference / (1000 * 60 * 60 * 24));

      return {
        status: 200,
        body: createSuccessResponse({
          daysLeft,
          plan: dbSubscription.plan,
          status: dbSubscription.status,
          startDate: dbSubscription.startDate,
          endDate: dbSubscription.endDate,
          cancelAtPeriodEnd: dbSubscription.cancelAtPeriodEnd,
        }, requestId),
      };
    }

    // Fallback to Stripe API if not in our database
    const customer = await getOrCreateStripeCustomer(user.email);

    if (!customer) {
      return {
        status: 500,
        body: createErrorResponse(
          ErrorCodes.EXTERNAL_SERVICE_ERROR,
          'Customer not found',
          requestId
        ),
      };
    }

    if (!customer.subscriptions || customer.subscriptions.data.length === 0) {
      return {
        status: 404,
        body: createErrorResponse(
          ErrorCodes.NOT_FOUND,
          'No active subscription found',
          requestId
        ),
      };
    }

    const stripeSubscription = customer.subscriptions.data[0];
    const currentPeriodEnd = stripeSubscription.current_period_end;

    const currentDate = new Date();
    const endDate = new Date(currentPeriodEnd * 1000);
    const timeDifference = endDate.getTime() - currentDate.getTime();
    const daysLeft = Math.ceil(timeDifference / (1000 * 60 * 60 * 24));

    return {
      status: 200,
      body: createSuccessResponse({
        daysLeft,
        plan: user.isBusinessOwner ? 'business' : 'regular',
        status: stripeSubscription.status,
        startDate: new Date(stripeSubscription.current_period_start * 1000),
        endDate,
        cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
      }, requestId),
    };
  } catch (error) {
    logger.error({ error }, 'Failed to get subscription details');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.EXTERNAL_SERVICE_ERROR,
        'Failed to get subscription details',
        requestId
      ),
    };
  }
}

// Helper to map Stripe status to our status
function mapStripeStatus(stripeStatus: Stripe.Subscription.Status): SubscriptionStatus {
  switch (stripeStatus) {
    case 'active':
      return 'active';
    case 'canceled':
      return 'canceled';
    case 'past_due':
      return 'past_due';
    case 'unpaid':
      return 'unpaid';
    case 'trialing':
      return 'trialing';
    default:
      return 'expired';
  }
}

// Helper to determine plan type from price ID
function getPlanFromPriceId(priceId: string): SubscriptionPlan {
  if (priceId === PRICE_IDS.BUSINESS_OWNER) {
    return 'business';
  }
  return 'regular';
}

// Create or update subscription record
async function upsertSubscription(
  stripeSubscription: Stripe.Subscription,
  customerId: string,
  userId: string
) {
  const priceId = stripeSubscription.items.data[0]?.price.id || '';
  const plan = getPlanFromPriceId(priceId);
  const status = mapStripeStatus(stripeSubscription.status);
  const startDate = new Date(stripeSubscription.current_period_start * 1000);
  const endDate = new Date(stripeSubscription.current_period_end * 1000);

  // Check if subscription exists
  let subscription = await SubscriptionModel.findOne({
    stripeSubscriptionId: stripeSubscription.id,
  });

  if (subscription) {
    // Update existing subscription
    subscription.status = status;
    subscription.startDate = startDate;
    subscription.endDate = endDate;
    subscription.cancelAtPeriodEnd = stripeSubscription.cancel_at_period_end;
    if (stripeSubscription.canceled_at) {
      subscription.canceledAt = new Date(stripeSubscription.canceled_at * 1000);
    }
    await subscription.save();
  } else {
    // Create new subscription
    subscription = await SubscriptionModel.create({
      user: userId,
      stripeCustomerId: customerId,
      stripeSubscriptionId: stripeSubscription.id,
      stripePriceId: priceId,
      plan,
      status,
      startDate,
      endDate,
      cancelAtPeriodEnd: stripeSubscription.cancel_at_period_end,
    });
  }

  return subscription;
}

// Helper to extract ID from string or object (Stripe can return either)
function extractId(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'id' in value) return value.id;
  return null;
}

// Helper to find user by multiple criteria
async function findUserForWebhook(
  customerId: string,
  email: string | null,
  userId: string | null
): Promise<{ user: any; matchedBy: string } | null> {
  // Priority 1: Find by userId from metadata (most reliable)
  if (userId) {
    const user = await UserModel.findById(userId);
    if (user) return { user, matchedBy: 'userId' };
  }

  // Priority 2: Find by stripeCustomerId
  const userByCustomerId = await UserModel.findOne({ stripeCustomerId: customerId });
  if (userByCustomerId) return { user: userByCustomerId, matchedBy: 'stripeCustomerId' };

  // Priority 3: Find by email
  if (email) {
    const userByEmail = await UserModel.findOne({ email });
    if (userByEmail) return { user: userByEmail, matchedBy: 'email' };
  }

  return null;
}

// Process subscription and update user
async function processSubscriptionUpdate(
  stripeSubscription: Stripe.Subscription,
  customerId: string,
  user: any,
  eventType: string
): Promise<void> {
  // Create or update subscription record
  const subscription = await upsertSubscription(
    stripeSubscription,
    customerId,
    user._id.toString()
  );

  // Determine if subscription is active
  const isActive =
    eventType !== 'customer.subscription.deleted' &&
    (stripeSubscription.status === 'active' || stripeSubscription.status === 'trialing');

  // Update user with subscription details
  await UserModel.findByIdAndUpdate(user._id.toString(), {
    stripeCustomerId: customerId,
    subscription: {
      active: isActive,
      currentSubscription: subscription._id,
      endDate: isActive ? subscription.endDate : undefined,
    },
  });

  logger.info({
    userId: user._id.toString(),
    email: user.email,
    subscriptionId: subscription._id,
    stripeSubscriptionId: stripeSubscription.id,
    status: stripeSubscription.status,
    isActive,
    endDate: subscription.endDate,
    eventType,
  }, 'Subscription processed successfully');
}

// Handle Stripe webhook
export async function handleStripeWebhook(
  rawBody: string,
  signature: string,
  requestId: string
) {
  try {
    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        env.STRIPE_WEBHOOK_SECRET
      );
    } catch (err) {
      logger.error({ err }, 'Webhook signature verification failed');
      return {
        status: 400,
        body: createErrorResponse(
          ErrorCodes.VALIDATION_ERROR,
          `Webhook Error: ${err}`,
          requestId
        ),
      };
    }

    // Log all incoming webhook events for debugging
    logger.info({ eventType: event.type, eventId: event.id }, 'Webhook event received');

    // Handle checkout.session.completed - triggered when user completes checkout
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;

      logger.debug({
        sessionId: session.id,
        customer: session.customer,
        subscription: session.subscription,
        metadata: session.metadata,
      }, 'Processing checkout.session.completed');

      const customerId = extractId(session.customer);
      const subscriptionId = extractId(session.subscription);
      const userIdFromMetadata = session.metadata?.userId || null;

      if (!customerId || !subscriptionId) {
        logger.warn({
          customerId,
          subscriptionId,
          sessionId: session.id,
        }, 'Missing customerId or subscriptionId in checkout session');
        return {
          status: 200,
          body: createSuccessResponse({ received: true, skipped: 'missing_ids' }, requestId),
        };
      }

      try {
        const customer = await stripe.customers.retrieve(customerId) as Stripe.Customer;
        const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId);
        const email = customer.email;

        const result = await findUserForWebhook(customerId, email, userIdFromMetadata);

        if (!result) {
          logger.warn({
            customerId,
            email,
            userIdFromMetadata,
          }, 'User not found for checkout.session.completed');
          return {
            status: 200,
            body: createSuccessResponse({ received: true, skipped: 'user_not_found' }, requestId),
          };
        }

        await processSubscriptionUpdate(stripeSubscription, customerId, result.user, event.type);
        logger.info({
          matchedBy: result.matchedBy,
          userId: result.user._id.toString(),
        }, 'checkout.session.completed processed');
      } catch (err) {
        logger.error({ err, customerId, subscriptionId }, 'Error processing checkout.session.completed');
        throw err;
      }
    }

    // Handle invoice.paid - for initial subscription and renewals
    if (event.type === 'invoice.paid') {
      const invoice = event.data.object as Stripe.Invoice;

      logger.debug({
        invoiceId: invoice.id,
        customer: invoice.customer,
        subscription: invoice.subscription,
        billingReason: invoice.billing_reason,
      }, 'Processing invoice.paid');

      const customerId = extractId(invoice.customer);
      const subscriptionId = extractId(invoice.subscription);

      if (!customerId) {
        logger.warn({ invoiceId: invoice.id }, 'Missing customerId in invoice');
        return {
          status: 200,
          body: createSuccessResponse({ received: true, skipped: 'no_customer' }, requestId),
        };
      }

      if (!subscriptionId) {
        // This might be a one-time payment, not a subscription
        logger.debug({ invoiceId: invoice.id, customerId }, 'Invoice has no subscription (one-time payment?)');
        return {
          status: 200,
          body: createSuccessResponse({ received: true, skipped: 'no_subscription' }, requestId),
        };
      }

      try {
        const customer = await stripe.customers.retrieve(customerId) as Stripe.Customer;
        const stripeSubscription = await stripe.subscriptions.retrieve(subscriptionId);
        const email = customer.email;

        const result = await findUserForWebhook(customerId, email, null);

        if (!result) {
          logger.warn({
            customerId,
            email,
            subscriptionId,
          }, 'User not found for invoice.paid');
          return {
            status: 200,
            body: createSuccessResponse({ received: true, skipped: 'user_not_found' }, requestId),
          };
        }

        await processSubscriptionUpdate(stripeSubscription, customerId, result.user, event.type);
        logger.info({
          matchedBy: result.matchedBy,
          userId: result.user._id.toString(),
          billingReason: invoice.billing_reason,
        }, 'invoice.paid processed');
      } catch (err) {
        logger.error({ err, customerId, subscriptionId }, 'Error processing invoice.paid');
        throw err;
      }
    }

    // Handle subscription events
    if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const stripeSubscription = event.data.object as Stripe.Subscription;
      const customerId = extractId(stripeSubscription.customer);

      logger.debug({
        subscriptionId: stripeSubscription.id,
        customerId,
        status: stripeSubscription.status,
        eventType: event.type,
      }, `Processing ${event.type}`);

      if (!customerId) {
        logger.warn({ subscriptionId: stripeSubscription.id }, 'Missing customerId in subscription');
        return {
          status: 200,
          body: createSuccessResponse({ received: true, skipped: 'no_customer' }, requestId),
        };
      }

      try {
        const customer = await stripe.customers.retrieve(customerId) as Stripe.Customer;
        const email = customer.email;

        const result = await findUserForWebhook(customerId, email, null);

        if (!result) {
          logger.warn({
            customerId,
            email,
            subscriptionId: stripeSubscription.id,
          }, `User not found for ${event.type}`);
          return {
            status: 200,
            body: createSuccessResponse({ received: true, skipped: 'user_not_found' }, requestId),
          };
        }

        await processSubscriptionUpdate(stripeSubscription, customerId, result.user, event.type);
        logger.info({
          matchedBy: result.matchedBy,
          userId: result.user._id.toString(),
        }, `${event.type} processed`);
      } catch (err) {
        logger.error({ err, customerId, subscriptionId: stripeSubscription.id }, `Error processing ${event.type}`);
        throw err;
      }
    }

    return {
      status: 200,
      body: createSuccessResponse({ received: true }, requestId),
    };
  } catch (error) {
    const err = error as Error;
    logger.error({
      message: err.message,
      stack: err.stack,
    }, 'Webhook processing failed');
    return {
      status: 500,
      body: createErrorResponse(
        ErrorCodes.INTERNAL_ERROR,
        'Webhook processing failed',
        requestId
      ),
    };
  }
}
