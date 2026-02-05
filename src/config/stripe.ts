import Stripe from 'stripe';
import { env } from './env';

// Centralized Stripe configuration
export const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
  apiVersion: '2023-08-16',
  typescript: true,
});

export const PRICE_IDS = {
  REGULAR_CUSTOMER: env.REGULAR_CUSTOMER_PRICE_ID,
  BUSINESS_OWNER: env.BUSINESS_OWNER_PRICE_ID,
} as const;
