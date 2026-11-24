import { HealthResponse, PROTOCOL_VERSION } from '@ochno/protocol';
import { useCallback, useEffect, useState } from 'react';

import { getServerUrl } from './serverUrl';

export type ServerStatus =
  | { kind: 'checking' }
  | { kind: 'online' }
  | { kind: 'outdated'; serverVersion: number }
  | { kind: 'offline'; reason: string };

const TIMEOUT_MS = 5000;

/** Calls GET /health and reports whether this app can play on that server. */
export async function fetchServerStatus(): Promise<ServerStatus> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${getServerUrl()}/health`, { signal: controller.signal });
    const body = HealthResponse.parse(await res.json());
    return body.protocolVersion === PROTOCOL_VERSION
      ? { kind: 'online' }
      : { kind: 'outdated', serverVersion: body.protocolVersion };
  } catch (error) {
    if (controller.signal.aborted) return { kind: 'offline', reason: 'Timed out' };
    return { kind: 'offline', reason: error instanceof Error ? error.message : 'Unknown error' };
  } finally {
    clearTimeout(timeout);
  }
}

export function useServerHealth() {
  const [status, setStatus] = useState<ServerStatus>({ kind: 'checking' });

  useEffect(() => {
    let cancelled = false;
    void fetchServerStatus().then((next) => {
      if (!cancelled) setStatus(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const retry = useCallback(async () => {
    setStatus({ kind: 'checking' });
    setStatus(await fetchServerStatus());
  }, []);

  return { status, retry };
}
