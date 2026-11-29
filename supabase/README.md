# Supabase

Accounts (Auth) and the database behind profiles, stats, match history, blocks and reports.

- The **app** only uses Supabase Auth: an anonymous account on first launch, with Google linked later.
- The **game server** checks the app's Supabase token on every table join and account request, and is the only thing that reads or writes the tables (row-level security keeps the app's key out).
- In **development** you don't need any of this: the app uses a device identity (`dev:<uuid>`) and the server keeps data in a local PGlite database (`apps/server/.data`). The same migrations run there, and in the server tests.

## One-time setup (you)

1. Create a Supabase project at https://supabase.com (pick the region closest to your players).
2. **Authentication → Sign In / Providers**: enable **Anonymous sign-ins**.
3. **Authentication → Settings**: enable **Manual linking** (needed to add Google to a guest account).
4. Apply the migrations. Once `DATABASE_URL` is in `apps/server/.env` (step 6):

   ```powershell
   pnpm --filter @ochno/server migrate
   ```

   It records what it applied where the Supabase CLI does, so `pnpm dlx supabase db push`
   works too if you prefer the CLI.

5. App: put the project URL and publishable key in `apps/mobile/.env.local` (never commit it):

   ```
   EXPO_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable key, sb_publishable_...>
   ```

6. Game server: in `apps/server/.env` (never commit it):

   ```
   SUPABASE_URL=https://<ref>.supabase.co
   DATABASE_URL=<Connect (top bar) → Direct → Session pooler, with your database password>
   SUPABASE_SERVICE_ROLE_KEY=<Project settings → API Keys → secret key (sb_secret_...)>
   SUPPORT_EMAIL=<address shown on the account-deletion page>
   ```

   The service role key is only used to delete accounts. Keep it on the server.

### Saving an account with email

Guests save their account (and sign in on a new phone) with a 6-digit code sent by email.

1. **Authentication → Emails → Templates**: in **Change email address** and **Magic link**, add
   the code to the body, for example `<p>Your Ochno code: <strong>{{ .Token }}</strong></p>`.
   The default templates only contain a link, which the app doesn't use.
2. **Authentication → Emails → SMTP settings**: Supabase's built-in sender only delivers to
   members of your Supabase organization and a few emails an hour. Before real players use
   it, set up your own SMTP (for example Resend or Brevo, both have free tiers).

### Google sign-in

1. In Google Cloud Console, set up the OAuth consent screen, then create an **OAuth client ID** of type **Web application** with this authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`.
2. **Supabase → Authentication → Sign In / Providers → Google**: enable it and paste the client ID and secret.
3. **Supabase → Authentication → URL Configuration → Redirect URLs**: add `ochno://auth/callback`, and for development in Expo Go `exp://**`.

Players then tap **Settings → Link Google**. If that Google account already has Ochno progress, the app offers to switch the phone to it.

## Migrations

- `20261124000000_profiles.sql`: `profiles` (display name), readable and editable by its owner.
- `20261125000000_stats_history_safety.sql`: `player_stats`, `matches`, `match_players`, `blocks`, `reports`, and `record_match()`, which records a finished match and updates everyone's stats in one transaction. Server only.

Deleting an account (in the app, or the web page at `<server>/account/delete`) removes the Supabase user; the database cascades remove the profile, stats, the player's seats in match history, and their blocks. Reports they filed or received stay for review, without the account.
