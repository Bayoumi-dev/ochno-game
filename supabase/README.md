# Supabase

Accounts, profiles, stats and match history live in Supabase (Postgres + Auth).
The game server verifies Supabase access tokens when players join a room (milestone M4).

## One-time setup (you)

1. Create a Supabase project at https://supabase.com (pick the region closest to your players).
2. In **Authentication → Sign In / Providers**, enable **Anonymous sign-ins**.
3. Install the CLI (`pnpm dlx supabase --help`), then link and push the migrations:

   ```powershell
   pnpm dlx supabase login
   pnpm dlx supabase link --project-ref <your-project-ref>
   pnpm dlx supabase db push
   ```

4. Put the project URL and anon key in `apps/mobile/.env.local` (never commit it):

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```

## Migrations

- `migrations/20261124000000_profiles.sql`: `profiles` table with row-level security (each player can only read and change their own row).
