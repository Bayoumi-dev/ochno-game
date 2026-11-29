import * as Sentry from '@sentry/node';
import { logger } from 'colyseus';

/**
 * Error reporting. Sentry only runs when `SENTRY_DSN` is set (staging and production);
 * without it errors are just logged.
 */
const dsn = process.env.SENTRY_DSN;
const environment = process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development';

if (dsn) {
  Sentry.init({
    dsn,
    environment,
    release: process.env.RELEASE,
    // Errors only, without tracing.
    tracesSampleRate: 0,
  });
}

export const monitoringEnabled = Boolean(dsn);

/** Logs an error and, when Sentry is on, reports it with where it happened. */
export function reportError(error: unknown, where: string, extra: Record<string, unknown> = {}) {
  logger.error(
    `${where}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
  );
  if (dsn) Sentry.captureException(error, { tags: { where }, extra });
}

/** Sends what's queued before the process exits. */
export async function flushMonitoring() {
  if (dsn) await Sentry.flush(2000);
}
