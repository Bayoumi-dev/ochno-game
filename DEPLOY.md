# Deploying Ochno

Two environments, each with its own game server and app build:

|                 | Staging                                      | Production                       |
| --------------- | -------------------------------------------- | -------------------------------- |
| Game server     | `ochno-staging` on Fly.io                    | `ochno-production` on Fly.io     |
| Config          | `fly.staging.toml`                           | `fly.production.toml`            |
| Deployed        | Automatically on every push to `master`      | By hand (Actions → Deploy)       |
| App build       | `eas build --profile staging` (APK, testers) | `eas build --profile production` |
| App id          | `com.ochno.app.staging`                      | `com.ochno.app`                  |
| Test identities | Accepted (games not saved)                   | Refused                          |

The server image is the `Dockerfile` at the repository root, so any Docker host works. Fly.io is
what the configs are written for. Region: `fra` (Frankfurt). Change `primary_region` to the
region nearest your players.

## One-time setup

1. **Supabase**: follow `supabase/README.md`. Note the project URL, the transaction-pooler
   connection string and the service-role key.
2. **Sentry** (optional but recommended): create two projects, `ochno-server` (Node) and
   `ochno-app` (React Native). Note each DSN.
3. **Fly.io**: install `flyctl`, then sign in with `fly auth login`. From the repository root:

   ```powershell
   fly apps create ochno-staging
   ```

   ```powershell
   fly secrets set --app ochno-staging SUPABASE_URL=https://<ref>.supabase.co DATABASE_URL="<pooler connection string>" SUPABASE_SERVICE_ROLE_KEY=<key> SENTRY_DSN=<server dsn>
   ```

   ```powershell
   fly deploy --config fly.staging.toml
   ```

   Repeat with `ochno-production` and `fly.production.toml`, adding `SUPPORT_EMAIL=<address>`.

4. **Automatic deploys**: in GitHub → Settings → Secrets and variables → Actions, add the secret
   `FLY_API_TOKEN` (from `fly tokens create deploy`) and the variable `DEPLOY_ENABLED` = `true`.
5. **App builds**: `npx eas-cli@latest login`, then `npx eas-cli@latest init` in `apps/mobile`.
   Add the Supabase URL and anon key and the app's Sentry DSN as EAS environment variables:
   `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and `EXPO_PUBLIC_SENTRY_DSN`,
   for the `preview` (staging) and `production` environments. To upload source maps so crash
   stacks show our code, also add `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT`, and
   remove `SENTRY_DISABLE_AUTO_UPLOAD` from `eas.json`.

## On your own VPS (instead of Fly.io)

`deploy/vps` runs the same image on any Ubuntu or Debian server, behind Caddy, which gets and
renews the HTTPS certificate by itself. You need SSH key access as root (or a sudo user) and the
secrets in `apps/server/.env`. From the repository root, in Git Bash:

```bash
deploy/vps/deploy.sh root@<vps-ip>
```

The first run installs Docker. Each run uploads the server code from your working copy, copies
the secrets to `/opt/ochno/deploy/vps/server.env` on the VPS, rebuilds and restarts the
server, and waits for `/health`. Without a domain it serves `https://<ip-with-dashes>.sslip.io`.
To use your own domain, point its DNS A record at the VPS and pass the domain as the second
argument. Logs:
`ssh root@<vps-ip> 'cd /opt/ochno/deploy/vps && docker compose logs -f server'`.

Building the app on Windows without EAS: `npx expo prebuild --platform android` with
`APP_VARIANT=staging`, then `gradlew assembleRelease` in `apps/mobile/android` with
`EXPO_PUBLIC_SERVER_URL` set. If the native build fails with `ninja: error: mkdir(...)` (a path
over 260 characters), build from a copy of the repository at a short path such as `C:\o`
(`robocopy <repo> C:\o /E /XD node_modules .git android`, then `pnpm install`). A `subst` drive
doesn't help: Gradle resolves the native modules back to their real paths.

## Releasing

```powershell
cd apps/mobile; npx eas-cli@latest build --profile staging --platform android
```

Testers install the APK from the link EAS prints. When staging looks good, deploy the production
server (Actions → Deploy → Run workflow → production), then:

```powershell
cd apps/mobile; npx eas-cli@latest build --profile production --platform android
```

Bump `PROTOCOL_VERSION` in `packages/protocol` whenever messages change. Older apps are then told
to update instead of desyncing, so deploy the server first and release the app right after.

## What a deploy does to games

Tables live in the server's memory. A deploy stops the old machine after up to 30 s, and players
at a table land on the home screen: they can't rejoin a table from the old machine. Deploy
production when few people are playing. Before running more than one machine, add Redis (Colyseus
presence and driver) so tables can be found across machines.

## Load test

`apps/server/scripts/load.ts` plays many tables of headless players against a server and
checks how fast moves are answered:

```powershell
pnpm --filter @ochno/server load -- --tables 300 --seconds 90
```

Add `--url https://ochno-staging.fly.dev` to test staging. It passes when 95% of moves are
answered within 250 ms, the server's event loop stays under 100 ms of lag, and nobody is dropped.

## Watching it

- `GET /health` reports the protocol version, uptime, open tables (`rooms`), connected
  players, memory and event-loop lag (`eventLoopLagMs`, p99 over the last minute).
- Server errors, including any bug in a table, go to Sentry with the table code. A broken table
  is logged and reported but doesn't stop the server.
- App crashes and render errors go to Sentry from staging and production builds only.
