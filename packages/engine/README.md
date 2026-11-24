# @ochno/engine

The Ochno rules as pure, deterministic TypeScript. The same code runs on the game server (online matches) and in the app (offline games against bots, move hints).

## How it works

```ts
const { state, events } = createMatch({ players, seed: 42, rules: { stackDraws: true } });
const result = applyAction(state, { type: 'play', playerId: 'p1', cardId: 'tide-7-0' });
if (result.ok) {
  // result.state is the new state; result.events say what happened, in order.
  const view = viewFor(result.state, 'p2'); // what p2 may see
  const seen = eventsFor(result.events, 'p2'); // events with p1's drawn cards hidden
}
```

- `applyAction` never mutates its input and never throws on a bad move; it returns an error code instead.
- The RNG state lives inside `GameState`, so a seed plus the list of actions replays a match exactly.
- `viewFor` is the only thing the server sends to players. Other hands and the draw pile never leave the server.
- Bots (`chooseBotAction`) decide from a `PlayerView`, so they can't cheat either.

## Rules as implemented

- 108-card deck, 7 cards each. The first card is flipped; a wild goes back under the pile.
- Match the suit in play or the number/symbol, or play a wild (choosing the next suit).
- Skip, Reverse (works as Skip with 2 players), Draw Two, Wild, Wild +4.
- No playable card: draw one. If it's playable you may play it or pass; otherwise the turn passes.
- **Ochno!**: call it with two cards or fewer. Going down to one card without calling lets any other player catch you (draw 2) until the next player acts; calling late still protects you.
- The round winner scores the cards left in other hands (numbers at face value, actions 20, wilds 50). First to 500 wins.
- A final Draw Two / Wild +4 still makes the next player draw, and those cards count.

House rules (`Rules`): `stackDraws`, `drawUntilPlayable`, `handSize`, `targetScore`.

Not yet implemented: Wild +4 challenge, 7-0 swap, jump-in.

## Checks

- `pnpm test`: rule tests, plus property tests that play random matches and check after every action that all 108 cards are accounted for and no view or event reveals a hidden card.
- `pnpm sim`: plays 10,000 bot matches across table sizes and house rules, then 1v1 duels between bot levels.
