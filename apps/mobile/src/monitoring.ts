import * as Sentry from '@sentry/react-native';
import type { ComponentType } from 'react';

import { APP_VARIANT } from '@/net/variant';

/**
 * Crash and error reports. On only in builds with EXPO_PUBLIC_SENTRY_DSN (staging and
 * production); development and Expo Go send nothing.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
const enabled = Boolean(dsn) && !__DEV__;

if (enabled) {
  Sentry.init({
    dsn,
    environment: APP_VARIANT,
    // Errors and crashes only: no performance tracing, replays or personal data.
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
}

/** Wraps the root so render errors are reported too. */
export function withMonitoring(Root: ComponentType): ComponentType {
  return enabled ? Sentry.wrap(Root) : Root;
}

/** Reports an error we caught and handled, when reporting is on. */
export function reportError(error: unknown, where: string) {
  if (enabled) Sentry.captureException(error, { tags: { where } });
}
