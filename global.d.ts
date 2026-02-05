declare global {
  namespace NodeJS {
    interface ProcessEnv {
      PORT: number;
      MONGODB_URI: string;
      STRIPE_SECRET_KEY: string;
      STRIPE_WEBHOOK_SECRET: string;
      REGULAR_CUSTOMER_PRICE_ID: string;
      BUSINESS_OWNER_PRICE_ID: string;
      FB_CLIENT_EMAIL: string;
      FB_PRIVATE_KEY: string;
      FB_PROJECT_ID: string;
    }
  }
}

export {};
