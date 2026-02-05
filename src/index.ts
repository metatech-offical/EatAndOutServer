import { app } from './app';
import { connectDatabase } from './config';
import { logger } from './lib/logger';
import { env } from './config/env';
import { startSubscriptionCron } from './services/subscription-cron';

async function main() {
  try {
    // Connect to database
    await connectDatabase();

    // Start the server
    app.listen(env.PORT);

    // Start subscription expiration cron job
    startSubscriptionCron();

    // NestJS-style startup banner
    logger.logStartup(env.PORT, env.NODE_ENV);

    // Graceful shutdown
    const shutdown = async () => {
      logger.info('Shutting down server...');
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (error) {
    logger.fatal('Failed to start server', { error: (error as Error).message });
    process.exit(1);
  }
}

main();
