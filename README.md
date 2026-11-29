# Ochno

An online multiplayer card game for Android, built with React Native (Expo) and a Colyseus game server.
See [PLAN.md](PLAN.md) for the full product and build plan.

## Layout

| Path                | What it is                                               |
| ------------------- | -------------------------------------------------------- |
| `apps/mobile`       | Expo app (Expo Router, TypeScript)                       |
| `apps/server`       | Colyseus game server: authoritative rooms, `GET /health` |
| `packages/engine`   | Pure, deterministic game rules shared by app and server  |
| `packages/protocol` | Messages between app and server, validated with zod      |
| `supabase`          | Database migrations for accounts and stats               |

## Requirements

- Node 22+, pnpm 10 (`corepack enable`)
- Android Studio with an emulator, or an Android phone with USB debugging

## Getting started

```powershell
pnpm install
```

Run the game server (port 2567):

```powershell
pnpm dev:server
```

In a second terminal, start Metro and open the app in Expo Go on a running emulator (or press `a` later):

```powershell
pnpm --filter @ochno/mobile android
```

The home screen shows whether the app can reach the server. On a physical phone, install Expo Go, scan the QR code from `pnpm dev:mobile`, keep the phone and PC on the same Wi-Fi, and allow Node.js through Windows Firewall on private networks.

### Playing online in development

1. Start the game server: `pnpm dev:server` (port 2567).
2. On each device, open the app, tap **Play online**, enter a name. One device taps **Create table** and shares the 6-character code; the other enters it and taps **Join table**. The host taps **Start game** (empty seats can be filled with bots). Or both tap **Quick match**: they land at the same public table, which starts on its own after 20 seconds with bots in the empty seats.

Each turn has a 20-second clock. When it runs out the server draws (and passes) for you; after two timeouts in a row a bot plays your seat until you tap **I'm back**. If the app closes mid-game, the home screen offers **Rejoin**. To reach the end of a match quickly, start the server with `DEV_TARGET_SCORE=50` (development only).

Without Supabase configured, each device gets a random development identity (`dev:<id>`), which the server accepts only outside production. See `apps/mobile/.env.example`, `apps/server/.env.example` and `supabase/README.md` to switch to real anonymous accounts.

**Android emulators:** connections from an emulator to the PC's network address get reset after a few seconds on this machine, so route the emulator through adb instead:

```powershell
adb reverse tcp:2567 tcp:2567
```

```powershell
adb reverse tcp:8081 tcp:8081
```

```powershell
$env:EXPO_PUBLIC_SERVER_URL = "http://localhost:2567"; pnpm --filter @ochno/mobile start -- --localhost
```

Then open the app in Expo Go with `exp://localhost:8081`. Physical phones on the same Wi-Fi don't need this.

### Accounts, stats and invites in development

The game server keeps profiles, stats, match history, blocks and reports. Without `DATABASE_URL` it uses a local Postgres (PGlite) in `apps/server/.data/` with the Supabase migrations applied, so Profile and Settings work with no setup; delete that folder to start over. The app talks to it through the server's account API (`/me`, `/me/blocks`, `/reports`), with the same sign-in as joining a table. `supabase/README.md` covers the real Supabase project and Google sign-in.

Invite links open Play online with the code filled in. In Expo Go they look like `exp://<host>:8081/--/join/ABC234`; in a real build, `ochno://join/ABC234`. Once the website exists, set `EXPO_PUBLIC_INVITE_URL=https://<domain>/join` so shared links are normal web links (Android App Links then need the domain's `assetlinks.json`).

### Sound effects

The sounds in `apps/mobile/assets/sounds/` are synthesized placeholders. To change one, edit its recipe and regenerate them all (needs Python with numpy):

```powershell
python apps/mobile/scripts/make-sounds.py
```

To use a sound designer's files instead, replace the `.wav` files with the same names. Players can turn sound, vibration and other players' reactions off in the table menu (the ☰ button or Android Back). Card animations follow Android's "Remove animations" setting.

### Native (development) builds on Windows

`npx expo run:android` currently fails on this machine: the React Native C++ build creates paths longer than Windows' 260-character limit, and the Android SDK's CMake 3.22 ships Ninja 1.10, which can't use long paths. Expo Go covers everything up to M3. Before we need a development build, pick one fix:

- Build in the cloud with EAS (`npx eas-cli build --profile development --platform android`), or
- Enable Windows long paths (admin: `LongPathsEnabled` = 1) **and** install a newer CMake (4.x, which ships Ninja 1.12+) from Android Studio's SDK Manager.

### Accessibility and tablets

Cards read as their name and suit plus "playable" or "not playable" on your turn, TalkBack announces each play and reads your remaining turn time at 10 and 5 seconds, and every button is at least 48 dp. Card faces keep their size when the system font is enlarged; the table's text grows up to 1.3×, and menus grow freely. On tablets and unfolded foldables (600 dp and wider) the cards get bigger, menus and sheets stay in a centered column, and in landscape the table shrinks to fit. Android 16 and later ignore our portrait lock on large screens, so landscape has to work.

To try a tablet layout on the phone emulator:

```powershell
adb shell wm size 1600x2560; adb shell wm density 320
```

```powershell
adb shell wm size reset; adb shell wm density reset
```

## Deploying

Staging and production servers, release builds, error reporting and the load test are covered in [DEPLOY.md](DEPLOY.md).

## Checks

```powershell
pnpm check
```

Runs lint, typecheck and tests in every workspace (the same as CI).
