import { fileURLToPath } from 'node:url';

import { logger } from 'colyseus';

import { openLocalDatabase, openRemoteDatabase } from './db';
import { SqlStore, type Store } from './store';

export type { MatchRecord, Store } from './store';
export { SqlStore } from './store';
export { openLocalDatabase } from './db';

let current: Promise<Store> | null = null;

/** The store for this server process, opened on first use. */
export function getStore(): Promise<Store> {
  // A failed open isn't kept: the next request tries again.
  current ??= storeFromEnv(process.env).catch((error: unknown) => {
    current = null;
    throw error;
  });
  return current;
}

/** Tests swap in their own (throwaway) store. */
export function setStore(store: Store): void {
  current = Promise.resolve(store);
}

/**
 * Production: the Supabase database (`DATABASE_URL`), with accounts deleted through
 * Supabase's admin API. Development: a local PGlite database in `apps/server/.data`.
 */
export async function storeFromEnv(env: NodeJS.ProcessEnv): Promise<Store> {
  if (env.DATABASE_URL) {
    return new SqlStore(openRemoteDatabase(env.DATABASE_URL), {
      localAccounts: false,
      deleteAuthUser: supabaseAccountDeleter(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY),
    });
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is required in production');
  }
  const dir = env.LOCAL_DB_DIR ?? fileURLToPath(new URL('../../.data/pglite', import.meta.url));
  logger.info(`Using the local development database in ${dir}`);
  return new SqlStore(await openLocalDatabase(dir), { localAccounts: true });
}

/** Deletes a Supabase account (cascading to everything tied to it) with the admin API. */
function supabaseAccountDeleter(url: string | undefined, serviceRoleKey: string | undefined) {
  return async (userId: string) => {
    if (!url || !serviceRoleKey) {
      throw new Error('Deleting accounts needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
    }
    // New secret keys (sb_secret_...) aren't JWTs: they go in `apikey` only, and Supabase
    // signs the request for us. Legacy service_role keys are JWTs and go in both.
    const headers: Record<string, string> = serviceRoleKey.startsWith('sb_')
      ? { apikey: serviceRoleKey }
      : { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` };
    const res = await fetch(`${url}/auth/v1/admin/users/${userId}`, {
      method: 'DELETE',
      headers,
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Supabase refused to delete the account (${res.status})`);
    }
  };
}
