# Ochno — Android build plan (React Native, online from day one)

Source design: `Ochno Game Cards.pdf` (4 pages: card system sheet, game table screen, wild suit-picker sheet, single card at 600×840).
The PDF pages are flattened raster images, so there are no vector assets or font names to extract. Cards and shapes get rebuilt as code: crisp at any size, themeable and accessible.

**Scope decision:** v1 ships with **online multiplayer** (private rooms + quick match). Offline play against bots stays in, because it costs almost nothing once the engine is shared, and it powers the tutorial and no-network play.

---

## 1. What we're building

A shedding card game: match the top discard by **suit (colour + shape)** or **number/symbol**, play actions, call **"Ochno!"** at one card, first to empty their hand wins the round; points from opponents' hands carry across rounds ("Round 3 · 250 pts").

### Design system (from page 1)

| Token      | Value                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------- |
| Ember      | `#F0441F`, triangle ▲                                                                         |
| Tide       | `#2457E6`, circle ●                                                                           |
| Moss       | `#128A64`, square ■                                                                           |
| Volt       | `#FFC21A`, diamond ◆                                                                          |
| Background | near-black ink (~`#111216`), raised surfaces a step lighter                                   |
| Cream      | bezel and primary button (~`#F4EFE4`; confirm exact hex with the designer)                    |
| Card       | 5:7 ratio, corner radius 1.05em, cream bezel                                                  |
| Index      | numeral + suit shape on the top edge, readable when fanned                                    |
| Ink band   | bottom strip: card name (left) + suit name (right). Same text becomes the screen-reader label |
| Center     | large numeral/symbol with an offset drop shadow, over a big translucent suit shape            |

Card types: numbers 0–9 ×4 suits, Skip (⊘), Reverse (⇄), Draw Two (+2), Wild (grid + four shapes), Wild +4, card back (dark, four shapes in a ring, "ochno" wordmark).

### Screens in the mockups

- **Game table**: top bar (logo, round + points, menu); opponent chips (avatar initials, card count, highlighted when on 1 card); central circular table with direction label ("CLOCKWISE") on a dashed arc, draw pile ("42 left"), discard pile (slightly rotated stack), match hint pill ("● Match Tide or a 7"); turn prompt; fanned hand on an arc with unplayable cards dimmed; actions: Draw / Play card / Ochno!
- **Suit picker** (bottom sheet after a Wild): "Pick the next suit", threat context ("Omar has 1 card. Choose wisely."), 2×2 suit tiles with "N in your hand", confirm "Play as Tide".

### Screens to design and add (not in the PDF)

- **Online**: sign-in / choose a name, Play hub (Quick match · Create room · Join with code · Play vs bots), Lobby (room code, share button, seats, ready state, host settings), Matchmaking ("Finding players…" with a countdown before bots fill seats), Reconnecting overlay, Opponent-disconnected state on their chip.
- **Table additions**: turn timer ring on the active player's chip, emote button and bubbles.
- **Meta**: Round end / scoreboard, Match end + Rematch, Profile & stats, Match history, Settings (incl. Delete account), How to play / tutorial.

---

## 2. Tech stack

| Concern         | Choice                                                                                                                                  | Why                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Repo            | **pnpm workspaces + Turborepo** monorepo                                                                                                | One engine shared by phone and server                                                                          |
| Mobile          | **Expo** (latest SDK, New Architecture, TypeScript strict), Expo Router                                                                 | Fast path to a polished Android build; EAS handles signing and AABs                                            |
| Card rendering  | RN `View`s + **react-native-svg**                                                                                                       | Vector-crisp, and real views carry `accessibilityLabel`                                                        |
| Animation       | **Reanimated** + **Gesture Handler**                                                                                                    | UI-thread 60fps deal/play/draw/fan/drag                                                                        |
| Bottom sheets   | @gorhom/bottom-sheet                                                                                                                    | Suit picker, pause menu, emotes                                                                                |
| Client state    | Zustand (game) + TanStack Query (profile, stats, history)                                                                               |                                                                                                                |
| Local storage   | MMKV                                                                                                                                    | Settings, offline game resume, reconnection token                                                              |
| Game server     | **Colyseus** (Node, TypeScript)                                                                                                         | Authoritative rooms, matchmaking, room codes and reconnection are built in, and it runs our TS engine natively |
| Accounts + data | **Supabase** (Postgres + Auth)                                                                                                          | Anonymous sign-in on first launch, link Google later; profiles, stats, match history                           |
| Validation      | zod schemas in a shared `protocol` package                                                                                              | Server never trusts a client message                                                                           |
| Hosting         | Fly.io (or Railway) for the game server, single region near your players to start; Redis added when we run more than one server process |                                                                                                                |
| Quality         | Vitest/Jest, React Native Testing Library, fast-check, `@colyseus/testing`, Maestro (E2E), k6 or a headless-bot script for load         |                                                                                                                |
| Ops             | EAS Build + EAS Update, Sentry (app + server), GitHub Actions CI                                                                        |                                                                                                                |

Note: Expo in a pnpm monorepo works best with `node-linker=hoisted` in `.npmrc`.

---

## 3. Architecture

```
ochno/
  apps/
    mobile/                  # Expo app
      app/                   # Expo Router screens: index, play, lobby/[code], game, profile, settings, how-to-play
      src/
        components/          # Card/, Hand, Table, OpponentChip, SuitPicker, TurnTimer, Emotes, Button
        design/              # tokens.ts, shapes.tsx
        net/                 # Colyseus client, reconnection, message queue
        store/               # game store (online + offline drivers behind one interface)
        animation/           # GameEvent -> animation choreography
        audio/, haptics/
    server/                  # Colyseus
      src/
        rooms/OchnoRoom.ts   # seats, turn timer, bot takeover, reconnection window
        auth.ts              # verify Supabase JWT on join
        persistence.ts       # write match results / stats to Postgres
  packages/
    engine/                  # PURE TypeScript, no React/Node imports (lint-enforced)
      types.ts, deck.ts, rules.ts, reducer.ts, scoring.ts
      view.ts                # viewFor(state, playerId) -> redacted PlayerView
      bots/
    protocol/                # client<->server message types + zod schemas, protocol version
  supabase/                  # SQL migrations, row-level security policies
```

### How a move flows

```
Phone: tap "Play card"
  -> engine.canPlay() locally (instant feedback, dims illegal cards)
  -> send { type: "play", cardId, chosenSuit?, stateVersion }
Server (OchnoRoom):
  -> zod-validate -> check it's this player's turn and stateVersion matches
  -> engine.applyAction(state, action) -> { newState, events }
  -> for each player: send viewFor(newState, player) + events redacted for that player
Phone:
  -> queue events -> play animations in order -> settle on the new PlayerView
```

**Key principles**

1. **Server-authoritative.** The phone never decides an outcome; it sends intents.
2. **Hidden information stays hidden.** Clients only ever receive their own hand, opponents' card _counts_, the discard pile and the draw-pile _count_. Deck order and the RNG seed never leave the server. (We send per-player views as messages rather than relying on Colyseus schema sync for the hands.)
3. **One engine everywhere.** `packages/engine` runs on the server for online games and on the phone for offline/bot games and move previews.
4. **Versioned state.** Every action carries `stateVersion`; stale or duplicate actions are rejected, so double-taps and laggy resends are harmless.
5. **Protocol version** checked on join; an outdated app is told to update instead of desyncing.

---

## 4. Online features (v1)

| Feature                 | Behaviour                                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Identity**            | Anonymous Supabase account on first launch + pick a display name; optional "Sign in with Google" to keep progress across devices                                                                 |
| **Private room**        | Host creates a room → 6-character code + share link (`https://<domain>/join/ABC123`, Android App Link opens the app). 2–4 players. Host sets house rules and can fill empty seats with bots      |
| **Quick match**         | Join a public 4-seat room; after ~20 s, bots fill the empty seats so nobody waits forever                                                                                                        |
| **Turn timer**          | 20 s per turn (shown as a ring on the chip). On timeout: auto-draw and pass. Two timeouts in a row → a bot takes over the seat until the player returns                                          |
| **Disconnects**         | Seat held for 60 s (Colyseus `allowReconnection`); a bot plays meanwhile; returning restores the seat. Reconnection token stored in MMKV so an app restart can rejoin                            |
| **Ochno! call & catch** | Server resolves it. Calling is valid from the moment you're down to 2 cards until your next turn starts. Others get a "Catch!" button for a short window; the server takes the first valid catch |
| **Emotes**              | A fixed set of preset reactions, rate-limited. **No free-text chat in v1** (avoids moderation work and Play user-generated-content policy)                                                       |
| **Rematch**             | Same seats, new match, one tap from the match-end screen                                                                                                                                         |
| **Stats & history**     | Wins, rounds, points, Ochno catches; last 20 matches                                                                                                                                             |
| **Block / report**      | Block a player (never matched again); report sends match id to a review table                                                                                                                    |

Later (v1.x+): friends list, invites by notification, ranked matchmaking with ratings, spectators, cosmetic card backs.

---

## 5. Rules spec (default, all configurable per room)

- **Deck (108)**: per suit one 0, two each of 1–9, two Skip, two Reverse, two Draw Two; plus 4 Wild and 4 Wild +4.
- **Deal** 7 each; flip the first discard (re-flip if it's a Wild +4).
- **Play** a card matching suit or number/symbol, or any Wild. Otherwise draw 1; you may play it if legal.
- **Skip / Reverse / +2 / Wild / +4** standard behaviour; Reverse with 2 players acts as Skip.
- **Ochno!** as in section 4; a successful catch makes the offender draw 2.
- **Scoring**: winner gets the sum of opponents' cards (numbers = face value, actions = 20, wilds = 50). First to 500 wins the match.
- **House-rule toggles**: stacking +2/+4, Wild +4 challenge, draw-until-playable, 7-0 swap, jump-in. (Jump-in is the hardest online because it's a race; ship it last.)

**Legal note:** the mechanics are a common genre, but keep the brand distinct. Don't mention other card-game trademarks in the app, store listing or ASO keywords.

---

## 6. Bots

Used for offline play, quick-match seat filling, and taking over disconnected or idle players.

- **Easy**: random legal move, sometimes forgets "Ochno!".
- **Normal**: plays actions when the next player is low, picks the suit it holds most of, keeps Wilds for later.
- **Hard**: tracks seen cards, targets the leader, saves +4 for a player on 1 card.
- Bots on the server only see their own `PlayerView`, never the full state, so they can't cheat.
- Human-feeling delay of 600–1200 ms.

---

## 7. Game-feel and animation checklist

- Deal animation from the draw pile to each seat.
- Hand: cards on an arc, overlap shrinks as the hand grows, horizontal scroll past ~10 cards. Tap lifts the card; "Play card" or drag-up plays it.
- Legal cards at full opacity, illegal ones dimmed (as in the mock).
- **Optimistic play**: your card starts flying the instant you tap; if the server rejects it (rare, since the same engine validated it), it springs back with a short shake.
- Opponent plays come from their chip position; their draws fly face-down.
- Reverse animates the direction arc; label flips CLOCKWISE ⇄ COUNTER.
- Opponent on 1 card: chip pulses with a Volt border. Turn timer ring turns Ember in the last 5 s, with a light haptic.
- Ochno! button: squash bounce, sound, stronger haptic.
- Respect the system "Remove animations" setting.

---

## 8. Android specifics

- Portrait lock, edge-to-edge with safe-area insets, predictive back gesture → pause sheet ("Leave match?") instead of quitting.
- **Android App Links** for room invite links (`assetlinks.json` on the domain).
- Network handling: show the Reconnecting overlay on socket drop; resume on `AppState` foreground; warn before leaving an online match.
- Adaptive icon (four shapes on ink) and splash screen from the card back.
- Target the API level Google Play currently requires; meet the 16 KB page size requirement (check any native libs added).
- Hermes on; profile on a low-end device (2–3 GB RAM) for 60fps with a full hand.

---

## 9. Security, privacy and Play policy

- Server-authoritative moves, zod validation on every message, per-client rate limits.
- Cryptographically random seed per match, server-side only.
- Supabase JWT verified on every room join; row-level security on all tables.
- **Account deletion** in-app _and_ via a web page (Play requires both when an app creates accounts).
- Privacy policy + Play **Data safety** form (account id, display name, gameplay data, crash logs).
- Not directed at children (avoid the Families policy); age rating via the IARC questionnaire.
- Later: Play Integrity API if cheating via modified clients appears.

---

## 10. Accessibility

- Every card: `accessibilityLabel` = ink band text ("Seven, Tide"), plus "playable" / "not playable".
- Suits are colour **and** shape, so colour-blind players are covered by design; dark numerals on Volt (as in the mock) for contrast.
- TalkBack announces events ("Omar played Draw Two. You draw 2.") and remaining turn time at 10 s and 5 s.
- Option to lengthen the turn timer in private rooms (host setting).
- Touch targets ≥ 48dp; scalable text in menus (not on card faces).

---

## 11. Testing

- **Engine**: unit tests for every rule; property tests with fast-check (card count always 108, `viewFor` never leaks another hand or deck order, a round always ends); 10,000 simulated bot-vs-bot games.
- **Server**: `@colyseus/testing` for room flows — join, play, stale action rejected, timeout → auto-draw, disconnect → bot takeover → rejoin, Ochno catch race.
- **Chaos**: headless clients that randomly drop and reconnect mid-game.
- **Load**: headless bot clients running a few hundred concurrent rooms against a staging server; watch CPU, memory, message latency.
- **Mobile**: RNTL for Hand, SuitPicker, Lobby; Maestro E2E for create room → join from a second emulator → play a round.
- **Visual**: dev-only Card gallery screen reproducing page 1 of the PDF.

---

## 12. Milestones

| #   | Milestone            | Done when                                                                                                          |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------ |
| M0  | Foundations          | Monorepo, Expo app on an Android phone, Colyseus server running locally, Supabase project, CI running lint + tests |
| M1  | Card system          | Card gallery screen matches page 1 of the PDF (all faces + back)                                                   |
| M2  | Engine + protocol    | Rules, scoring, `viewFor` redaction, bots, zod message schemas; tests and 10k simulations green                    |
| M3  | Table UI (offline)   | Full round vs 3 bots on the phone, suit picker working. Proves the UI against the engine before adding the network |
| M4  | First online game    | Anonymous sign-in, create room + join by code, two phones play a full round through the server                     |
| M5  | Online robustness    | Turn timer, disconnect/rejoin, bot takeover, Ochno catch, quick match with bot fill, rematch, app-version check    |
| M6  | Game feel            | Animations (incl. optimistic play), haptics, sound, emotes                                                         |
| M7  | Accounts & meta      | Google sign-in linking, profile, stats, history, block/report, settings, account deletion, invite links            |
| M8  | Production readiness | Staging + production servers, Sentry, load test passed, accessibility pass, low-end perf, tablet layout            |
| M9  | Release              | Icon, screenshots, privacy policy, Data safety, closed testing track with real players → production                |

M1 and M2 can run in parallel; everything after M3 depends on both.

---

## 13. Running costs (rough, small scale)

- Game server: one small VM handles hundreds of concurrent card-game rooms; a few dollars to low tens of dollars per month at launch.
- Supabase: free tier is enough for early testing; paid tier once real players arrive.
- Domain (for invite links and the privacy / account-deletion pages), Google Play developer account (one-time fee), EAS (free tier works; paid speeds up builds).

---

## 14. Open decisions

1. **Fonts and exact cream/ink hex values**: get the source design file (Figma) if one exists.
2. **Hosting region**: where most of your players are (sets latency).
3. **Domain** for invite links and policy pages.
4. **Monetisation**: none, paid, ads, or cosmetic card backs (affects store setup and privacy policy).
5. **Package id**: e.g. `com.<you>.ochno`.
