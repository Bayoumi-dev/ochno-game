import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Type only: PGlite (a whole Postgres in WebAssembly) loads on first use, so production,
// which talks to Supabase, never loads it.
import type { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

/** The little the store needs from a Postgres client; `pg` and PGlite both fit. */
export type Db = {
  query<Row = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
};

const MIGRATIONS = fileURLToPath(new URL('../../../../supabase/migrations', import.meta.url));

/**
 * Just enough of Supabase's `auth` schema for the migrations to run outside Supabase
 * (development and tests). Accounts appear in `auth.users` as players first show up.
 */
const SUPABASE_STAND_IN = `
  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key, created_at timestamptz default now());
  create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  -- Supabase Storage keeps its buckets here; the photos themselves live in Supabase only.
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text not null, public boolean default false);
  do $$ begin
    if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
  -- Like Supabase: the app's roles get table privileges by default; row-level security decides.
  grant usage on schema public to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

/**
 * An in-process Postgres (PGlite) with the Supabase migrations applied.
 * `dataDir` keeps data between runs; leave it out for a throwaway database (tests).
 */
export async function openLocalDatabase(dataDir?: string): Promise<PGlite> {
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const { PGlite } = await import('@electric-sql/pglite');
  const db = await PGlite.create(dataDir);
  await db.exec(SUPABASE_STAND_IN);
  await db.exec(
    'create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())',
  );
  const applied = new Set(
    (await db.query<{ name: string }>('select name from public._migrations')).rows.map(
      (r) => r.name,
    ),
  );
  const files = (await readdir(MIGRATIONS)).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    await db.exec(await readFile(path.join(MIGRATIONS, file), 'utf8'));
    await db.query('insert into public._migrations (name) values ($1)', [file]);
  }
  return db;
}

/** The Supabase database, through its connection pooler (`DATABASE_URL`). */
export function openRemoteDatabase(connectionString: string): Db {
  const pool = new pg.Pool({ connectionString, max: 5 });
  return {
    query: async <Row>(sql: string, params?: unknown[]) => {
      const result = await pool.query(sql, params);
      return { rows: result.rows as Row[] };
    },
  };
}
