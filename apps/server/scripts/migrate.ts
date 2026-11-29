/**
 * Applies `supabase/migrations` to the database in DATABASE_URL (from apps/server/.env), each
 * file in its own transaction, skipping the ones already applied:
 *
 *   pnpm --filter @ochno/server migrate
 *
 * It records them in `supabase_migrations.schema_migrations`, the table the Supabase CLI
 * uses, so `supabase db push` stays in step if you switch to the CLI later.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

process.loadEnvFile?.(fileURLToPath(new URL('../.env', import.meta.url)));
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set (apps/server/.env)');
  process.exit(2);
}

const dir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url));
const client = new pg.Client({ connectionString: url });
await client.connect();

await client.query(`
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version text primary key,
    statements text[],
    name text
  );
`);
const { rows } = await client.query<{ version: string }>(
  'select version from supabase_migrations.schema_migrations',
);
const applied = new Set(rows.map((r) => r.version));

const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
let count = 0;
for (const file of files) {
  const [version, ...rest] = path.basename(file, '.sql').split('_');
  if (!version || applied.has(version)) continue;
  const sql = await readFile(path.join(dir, file), 'utf8');
  try {
    await client.query('begin');
    await client.query(sql);
    await client.query(
      'insert into supabase_migrations.schema_migrations (version, statements, name) values ($1, $2, $3)',
      [version, [sql], rest.join('_')],
    );
    await client.query('commit');
    console.log(`applied ${file}`);
    count++;
  } catch (error) {
    await client.query('rollback');
    console.error(`failed on ${file}: ${String(error)}`);
    await client.end();
    process.exit(1);
  }
}
console.log(count ? `${count} migration(s) applied` : 'Already up to date');
await client.end();
