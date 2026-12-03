import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  absoluteSquare,
  HOME_PROGRESS,
  isSafeSquare,
  legalMoves,
  simulateMatch,
  type BotLevel,
  type LudoEvent,
  type LudoState,
} from '../index';

const level = fc.constantFrom<BotLevel>('easy', 'normal', 'hard');
const matchArb = fc.record({
  seed: fc.integer(),
  levels: fc.array(level, { minLength: 2, maxLength: 4 }),
  firstWinsOnly: fc.boolean(),
});

/** Throws with `message` unless `condition` holds. Cheaper than `expect` in a hot loop. */
function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

/** Checks that must hold after every single action of every game. */
function checkInvariants(state: LudoState, events: LudoEvent[], prevVersion: number | null) {
  if (prevVersion !== null) check(state.version === prevVersion + 1, 'version must step by 1');

  // Tokens of different colours only ever share a safe square.
  const owner = new Map<number, string>();
  for (const p of state.players) {
    const tokens = state.tokens[p.id]!;
    check(tokens.length === 4, 'four tokens each');
    for (const t of tokens) {
      check(Number.isInteger(t) && t >= -1 && t <= HOME_PROGRESS, `bad progress ${t}`);
      const square = absoluteSquare(p.colour, t);
      if (square === null || isSafeSquare(square)) continue;
      const other = owner.get(square);
      check(other === undefined || other === p.id, `square ${square} shared`);
      owner.set(square, p.id);
    }
    // With firstWinsOnly off, the last player is ranked without finishing.
    if (tokens.every((t) => t === HOME_PROGRESS)) {
      check(state.ranking.includes(p.id), `${p.id} finished but is not ranked`);
    }
  }

  if (state.status === 'playing') {
    check(!state.ranking.includes(state.players[state.turn]!.id), 'finished player on turn');
    if (state.phase === 'move') {
      check(state.dice !== null && legalMoves(state).length > 0, 'move phase without a move');
    } else {
      check(state.dice === null, 'dice left over in roll phase');
    }
    check(state.sixesInRow < 3, 'three sixes not forfeited');
    check(state.winner === null, 'winner while playing');
  } else {
    check(state.winner === state.ranking[0], 'winner must be ranked first');
    const last = events.at(-1);
    check(last?.type === 'matchWon' && last.playerId === state.winner, 'matchWon must come last');
  }

  for (const e of events) {
    if (e.type === 'rolled') check(e.value >= 1 && e.value <= 6, `bad roll ${e.value}`);
  }
}

function run(seed: number, levels: BotLevel[], firstWinsOnly: boolean) {
  let prev: number | null = null;
  const result = simulateMatch({
    seed,
    levels,
    rules: { firstWinsOnly },
    maxActions: 10_000,
    onStep: (state, events) => {
      checkInvariants(state, events, prev);
      prev = state.version;
    },
  });
  expect(result.state.status).toBe('over');
  expect(result.ranking).toHaveLength(firstWinsOnly ? 1 : levels.length);
  expect(new Set(result.ranking).size).toBe(result.ranking.length);
  const winner = result.state.tokens[result.winnerId]!;
  expect(winner.every((t) => t === HOME_PROGRESS)).toBe(true);
  return result;
}

describe('bot matches', () => {
  it('always end with a winner, never throw, and keep the invariants', () => {
    fc.assert(
      fc.property(matchArb, ({ seed, levels, firstWinsOnly }) => {
        run(seed, levels, firstWinsOnly);
      }),
      { numRuns: 60, seed: 20261129 },
    );
  }, 60_000);

  it.each([2, 3, 4])(
    'finish for %i players at every level',
    (n) => {
      for (const lvl of ['easy', 'normal', 'hard'] as const) {
        for (let seed = 0; seed < 5; seed++) {
          run(seed, new Array<BotLevel>(n).fill(lvl), seed % 2 === 0);
        }
      }
    },
    60_000,
  );

  it('replays exactly from the same seed', () => {
    const a = simulateMatch({ seed: 7, levels: ['easy', 'normal', 'hard', 'hard'] });
    const b = simulateMatch({ seed: 7, levels: ['easy', 'normal', 'hard', 'hard'] });
    expect(a).toEqual(b);
  });

  it('lets better bots win more often', () => {
    let hardWins = 0;
    const games = 60;
    for (let seed = 0; seed < games; seed++) {
      // Alternate seats so neither bot always has the first-roll advantage.
      const levels: BotLevel[] = seed % 2 ? ['hard', 'easy'] : ['easy', 'hard'];
      const { winnerId } = simulateMatch({ seed, levels });
      if (winnerId === `bot${levels.indexOf('hard')}`) hardWins++;
    }
    expect(hardWins).toBeGreaterThan(games / 2);
  }, 60_000);
});
