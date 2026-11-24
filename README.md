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

### Native (development) builds on Windows

`npx expo run:android` currently fails on this machine: the React Native C++ build creates paths longer than Windows' 260-character limit, and the Android SDK's CMake 3.22 ships Ninja 1.10, which can't use long paths. Expo Go covers everything up to M3. Before we need a development build, pick one fix:

- Build in the cloud with EAS (`npx eas-cli build --profile development --platform android`), or
- Enable Windows long paths (admin: `LongPathsEnabled` = 1) **and** install a newer CMake (4.x, which ships Ninja 1.12+) from Android Studio's SDK Manager.

## Checks

```powershell
pnpm check
```

Runs lint, typecheck and tests in every workspace (the same as CI).
