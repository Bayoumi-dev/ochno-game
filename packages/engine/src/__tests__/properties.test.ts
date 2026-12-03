import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  DECK_SIZE,
  eventsFor,
  simulateMatch,
  viewFor,
  type BotLevel,
  type GameEvent,
  type GameState,
} from '../index';

const level = fc.constantFrom<BotLevel>('easy', 'normal', 'hard');
const matchArb = fc.record({
  seed: fc.integer(),
  levels: fc.array(level, { minLength: 2, maxLength: 4 }),
  stackDraws: fc.boolean(),
  drawUntilPlayable: fc.boolean(),
});

const CARD_KINDS = new Set(['number', 'skip', 'reverse', 'drawTwo', 'wild', 'wildDrawFour']);

/** Ids of every card object anywhere inside `value`. */
function idsIn(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const v of value) idsIn(v, out);
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.id === 'string' && CARD_KINDS.has(o.kind as string)) out.add(o.id);
    for (const v of Object.values(o)) idsIn(v, out);
  }
  return out;
}

/** Checks that must hold after every single action of every game. */
function checkInvariants(state: GameState, events: GameEvent[]) {
  const r = state.round;
  const all = [...Object.values(r.hands).flat(), ...r.drawPile, ...r.discardPile];
  expect(all).toHaveLength(DECK_SIZE);
  expect(new Set(all.map((c) => c.id)).size).toBe(DECK_SIZE);
  expect(r.pendingDraw).toBeGreaterThanOrEqual(0);
  if (state.status === 'playing') {
    expect(r.discardPile.length).toBeGreaterThan(0);
    for (const hand of Object.values(r.hands)) expect(hand.length).toBeGreaterThan(0);
  }

  // Each player's view and events only ever mention cards they may know about:
  // their own hand, cards played face up, and the top of the discard pile.
  const publicIds = new Set<string>([r.discardPile.at(-1)!.id]);
  for (const e of events) {
    if (e.type === 'cardPlayed') publicIds.add(e.card.id);
    if (e.type === 'roundStarted') publicIds.add(e.firstCard.id);
  }
  for (const p of state.players) {
    const own = new Set((r.hands[p.id] ?? []).map((c) => c.id));
    for (const id of idsIn(viewFor(state, p.id))) {
      expect(own.has(id) || publicIds.has(id), `view for ${p.id} leaks ${id}`).toBe(true);
    }
    for (const e of eventsFor(events, p.id)) {
      if (e.type === 'cardsDrawn' && e.playerId !== p.id) expect(e.cards).toEqual([]);
    }
  }
}

// Thousands of whole matches: CPU-bound, so slow when other packages test alongside.
describe('engine properties', { timeout: 20_000 }, () => {
  it('conserves cards, hides hands and always finishes', () => {
    fc.assert(
      fc.property(matchArb, ({ seed, levels, stackDraws, drawUntilPlayable }) => {
        const result = simulateMatch({
          seed,
          levels,
          rules: { stackDraws, drawUntilPlayable, targetScore: 200 },
          onStep: checkInvariants,
        });
        expect(result.scores[result.winnerId]).toBeGreaterThanOrEqual(200);
      }),
      { numRuns: 60 },
    );
  });

  it('plays 1,000 full matches without an illegal move or a stuck game', () => {
    for (let seed = 0; seed < 1000; seed++) {
      const n = 2 + (seed % 3);
      const levels = (['easy', 'normal', 'hard', 'normal'] as BotLevel[]).slice(0, n);
      const result = simulateMatch({
        seed,
        levels,
        rules: { stackDraws: seed % 2 === 0, drawUntilPlayable: seed % 5 === 0 },
      });
      expect(result.scores[result.winnerId]).toBeGreaterThanOrEqual(500);
    }
  });

  it('replays identically from the same seed', () => {
    const a = simulateMatch({ seed: 4242, levels: ['hard', 'easy', 'normal'] });
    const b = simulateMatch({ seed: 4242, levels: ['hard', 'easy', 'normal'] });
    expect(a).toEqual(b);
  });
});
