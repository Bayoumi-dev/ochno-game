import { createRandom } from '@ochno/engine';
import { describe, expect, it } from 'vitest';

import {
  chooseBotAction,
  HOME_PROGRESS,
  legalMoves,
  START_OFFSET,
  type BotLevel,
  type LudoState,
} from '../index';
import { position, progressOn } from './helpers';

// Two players: a is red (start 0, so progress p is square p) and b is yellow; `progressOn`
// places yellow tokens by square.
const yellowOn = (square: number) => progressOn('yellow', square);
const pick = (state: LudoState, level: BotLevel, seed = 1) => {
  const action = chooseBotAction(state, 'a', level, createRandom(seed));
  if (action?.type !== 'move') throw new Error(`Expected a move, got ${JSON.stringify(action)}`);
  return action.token;
};

describe('chooseBotAction', () => {
  it('rolls in the roll phase and does nothing off turn or after the match', () => {
    const state = position({ tokens: { a: [10] } });
    for (const level of ['easy', 'normal', 'hard'] as const) {
      expect(chooseBotAction(state, 'a', level, () => 0)).toEqual({
        type: 'roll',
        playerId: 'a',
      });
      expect(chooseBotAction(state, 'b', level, () => 0)).toBeNull();
      expect(chooseBotAction({ ...state, status: 'over' }, 'a', level, () => 0)).toBeNull();
    }
  });

  it('easy picks any legal move', () => {
    const state = position({ tokens: { a: [-1, 4, HOME_PROGRESS - 3, 20] }, dice: 3 });
    const seen = new Set<number>();
    for (let seed = 0; seed < 50; seed++) seen.add(pick(state, 'easy', seed));
    expect([...seen].sort()).toEqual(legalMoves(state));
  });
});

describe('normal bot priorities', () => {
  it('captures before finishing', () => {
    // Token 0 can finish; token 1 can hit yellow on square 9.
    const state = position({ tokens: { a: [HOME_PROGRESS - 6, 3], b: [yellowOn(9)] }, dice: 6 });
    expect(pick(state, 'normal')).toBe(1);
  });

  it('finishes before leaving the yard', () => {
    const state = position({ tokens: { a: [HOME_PROGRESS - 6, -1] }, dice: 6 });
    expect(pick(state, 'normal')).toBe(0);
  });

  it('leaves the yard before moving onto a safe square', () => {
    // Token 1 could reach green's start square, which is safe.
    expect(pick(position({ tokens: { a: [-1, START_OFFSET.green - 6] }, dice: 6 }), 'normal')).toBe(
      0,
    );
  });

  it('moves onto a safe square before advancing the furthest token', () => {
    // Token 0 reaches green's start square; token 1 is further on but lands on square 26.
    const tokens = [START_OFFSET.green - 6, 20, HOME_PROGRESS, HOME_PROGRESS];
    expect(pick(position({ tokens: { a: tokens }, dice: 6 }), 'normal')).toBe(0);
  });

  it('escapes danger before advancing the furthest token', () => {
    // Yellow on square 7 threatens red on 10; moving 4 takes it out of reach.
    // Token 1 is further on and safe from it, moving from square 25 to 29.
    const state = position({ tokens: { a: [10, 25], b: [yellowOn(7)] }, dice: 4 });
    expect(pick(state, 'normal')).toBe(0);
  });

  it('otherwise advances the furthest token', () => {
    // Neither lands on a safe square: 5 → 7 and 18 → 20.
    expect(pick(position({ tokens: { a: [5, 18] }, dice: 2 }), 'normal')).toBe(1);
  });
});

describe('hard bot', () => {
  it('prefers capturing the opponent who has come further', () => {
    // Token 0 hits yellow progress 40 (square 18); token 1 hits yellow progress 14 (square 36).
    const state = position({ tokens: { a: [16, 34], b: [yellowOn(18), yellowOn(36)] }, dice: 2 });
    expect(pick(state, 'hard')).toBe(0);
    expect(pick(state, 'normal')).toBe(1); // Normal just takes the furthest capturer.
  });

  it('avoids landing just in front of an opponent', () => {
    // Moving token 1 from 34 to 37 would put it 2 squares ahead of yellow on square 35.
    const state = position({ tokens: { a: [1, 34], b: [yellowOn(35)] }, dice: 3 });
    expect(pick(state, 'hard')).toBe(0);
    expect(pick(state, 'normal')).toBe(1);
  });
});
