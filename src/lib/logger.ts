import chalk from 'chalk';

const isProduction = process.env.NODE_ENV === 'production';

// NestJS-style color scheme
const colors = {
  info: chalk.green,
  warn: chalk.yellow,
  error: chalk.red,
  debug: chalk.magenta,
  verbose: chalk.cyan,
  method: {
    GET: chalk.green,
    POST: chalk.yellow,
    PUT: chalk.blue,
    PATCH: chalk.cyan,
    DELETE: chalk.red,
    OPTIONS: chalk.gray,
  },
  status: (code: number) => {
    if (code >= 500) return chalk.red;
    if (code >= 400) return chalk.yellow;
    if (code >= 300) return chalk.cyan;
    if (code >= 200) return chalk.green;
    return chalk.white;
  },
};

// Format timestamp like NestJS
function formatTimestamp(): string {
  const now = new Date();
  const time = now.toLocaleTimeString('en-US', { hour12: false });
  const ms = now.getMilliseconds().toString().padStart(3, '0');
  return chalk.gray(`${time}.${ms}`);
}

// NestJS-style context badge
function formatContext(context: string): string {
  return chalk.yellow(`[${context}]`);
}

// Format method badge
function formatMethod(method: string): string {
  const colorFn = colors.method[method as keyof typeof colors.method] || chalk.white;
  return colorFn(method.padEnd(7));
}

// Format status code
function formatStatus(status: number): string {
  const colorFn = colors.status(status);
  return colorFn(status.toString());
}

// Format response time
function formatResponseTime(ms: number): string {
  if (ms < 100) return chalk.green(`${ms}ms`);
  if (ms < 500) return chalk.yellow(`${ms}ms`);
  return chalk.red(`${ms}ms`);
}

// Format URL path
function formatPath(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.pathname + urlObj.search;
  } catch {
    return url;
  }
}

// Main logger class - NestJS style
class NestStyleLogger {
  private context: string;

  constructor(context = 'Application') {
    this.context = context;
  }

  private log(level: string, message: string, data?: Record<string, unknown>): void {
    const timestamp = formatTimestamp();
    const ctx = formatContext(this.context);
    const levelBadge = this.getLevelBadge(level);

    let output = `${timestamp} ${levelBadge} ${ctx} ${message}`;

    if (data && Object.keys(data).length > 0 && !isProduction) {
      output += '\n' + chalk.gray(JSON.stringify(data, null, 2));
    }

    console.log(output);
  }

  private getLevelBadge(level: string): string {
    switch (level) {
      case 'info': return chalk.bgGreen.black(' INFO ');
      case 'warn': return chalk.bgYellow.black(' WARN ');
      case 'error': return chalk.bgRed.white(' ERROR ');
      case 'debug': return chalk.bgMagenta.white(' DEBUG ');
      case 'verbose': return chalk.bgCyan.black(' VERBOSE ');
      default: return chalk.bgWhite.black(` ${level.toUpperCase()} `);
    }
  }

  info(messageOrData: string | Record<string, unknown>, message?: string): void {
    if (typeof messageOrData === 'string') {
      this.log('info', messageOrData);
    } else {
      this.log('info', message || '', messageOrData);
    }
  }

  warn(messageOrData: string | Record<string, unknown>, message?: string): void {
    if (typeof messageOrData === 'string') {
      this.log('warn', messageOrData);
    } else {
      this.log('warn', message || '', messageOrData);
    }
  }

  error(messageOrData: string | Record<string, unknown>, message?: string): void {
    if (typeof messageOrData === 'string') {
      this.log('error', chalk.red(messageOrData));
    } else {
      this.log('error', chalk.red(message || ''), messageOrData);
    }
  }

  debug(messageOrData: string | Record<string, unknown>, message?: string): void {
    if (!isProduction) {
      if (typeof messageOrData === 'string') {
        this.log('debug', messageOrData);
      } else {
        this.log('debug', message || '', messageOrData);
      }
    }
  }

  verbose(messageOrData: string | Record<string, unknown>, message?: string): void {
    if (!isProduction) {
      if (typeof messageOrData === 'string') {
        this.log('verbose', messageOrData);
      } else {
        this.log('verbose', message || '', messageOrData);
      }
    }
  }

  fatal(messageOrData: string | Record<string, unknown>, message?: string): void {
    if (typeof messageOrData === 'string') {
      this.log('error', chalk.bgRed.white(` FATAL: ${messageOrData} `));
    } else {
      this.log('error', chalk.bgRed.white(` FATAL: ${message || ''} `), messageOrData);
    }
  }

  // HTTP Request logging - NestJS style
  logRequest(method: string, url: string, requestId: string): void {
    const timestamp = formatTimestamp();
    const ctx = formatContext('HTTP');
    const methodBadge = formatMethod(method);
    const path = formatPath(url);

    console.log(`${timestamp} ${chalk.bgGreen.black(' → ')} ${ctx} ${methodBadge} ${chalk.white(path)} ${chalk.gray(`[${requestId}]`)}`);
  }

  // HTTP Response logging - NestJS style
  logResponse(method: string, url: string, status: number, duration: number, requestId: string): void {
    const timestamp = formatTimestamp();
    const ctx = formatContext('HTTP');
    const methodBadge = formatMethod(method);
    const path = formatPath(url);
    const statusBadge = formatStatus(status);
    const time = formatResponseTime(duration);

    console.log(`${timestamp} ${chalk.bgBlue.white(' ← ')} ${ctx} ${methodBadge} ${chalk.white(path)} ${statusBadge} ${time} ${chalk.gray(`[${requestId}]`)}`);
  }

  // Server startup banner - NestJS style
  logStartup(port: number, env: string): void {
    console.log('');
    console.log(chalk.magenta('╔════════════════════════════════════════════════════════╗'));
    console.log(chalk.magenta('║') + chalk.white.bold('           🍽️  EatInOut API Server v2.0.0              ') + chalk.magenta('║'));
    console.log(chalk.magenta('╠════════════════════════════════════════════════════════╣'));
    console.log(chalk.magenta('║') + `  ${chalk.green('✓')} Server running on:  ${chalk.cyan(`http://localhost:${port}`)}        ` + chalk.magenta('║'));
    console.log(chalk.magenta('║') + `  ${chalk.green('✓')} Environment:        ${chalk.yellow(env.padEnd(24))}` + chalk.magenta('║'));
    console.log(chalk.magenta('║') + `  ${chalk.green('✓')} Swagger docs:       ${chalk.cyan(`http://localhost:${port}/swagger`)}  ` + chalk.magenta('║'));
    console.log(chalk.magenta('╚════════════════════════════════════════════════════════╝'));
    console.log('');
  }

  // Database connection log
  logDatabaseConnected(dbName: string): void {
    const timestamp = formatTimestamp();
    const ctx = formatContext('Database');
    console.log(`${timestamp} ${chalk.bgGreen.black(' INFO ')} ${ctx} ${chalk.green('✓')} Connected to MongoDB: ${chalk.cyan(dbName)}`);
  }

  // Module initialization log
  logModuleInit(moduleName: string): void {
    const timestamp = formatTimestamp();
    const ctx = formatContext(moduleName);
    console.log(`${timestamp} ${chalk.bgGreen.black(' INFO ')} ${ctx} ${chalk.green('✓')} Module initialized`);
  }

  child(context: string): NestStyleLogger {
    return new NestStyleLogger(context);
  }
}

// Export singleton instance
export const logger = new NestStyleLogger();

// Request-scoped logger factory
export function createRequestLogger(requestId: string) {
  return {
    info: (message: string, data?: Record<string, unknown>) => {
      logger.info(`[${requestId}] ${message}`, data);
    },
    warn: (message: string, data?: Record<string, unknown>) => {
      logger.warn(`[${requestId}] ${message}`, data);
    },
    error: (message: string, data?: Record<string, unknown>) => {
      logger.error(`[${requestId}] ${message}`, data);
    },
    debug: (message: string, data?: Record<string, unknown>) => {
      logger.debug(`[${requestId}] ${message}`, data);
    },
  };
}

export type Logger = typeof logger;
