import { expect } from 'vitest';

import {
  applyAction,
  createMatch,
  LAST_TRACK_PROGRESS,
  rollDie,
  START_OFFSET,
  TRACK_LENGTH,
  type Colour,
  type LudoAction,
  type LudoEvent,
  type LudoRules,
  type LudoState,
} from '../index';

export const PLAYERS = ['a', 'b', 'c', 'd'];

export const players = (n: number) => PLAYERS.slice(0, n).map((id) => ({ id, name: id }));

/**
 * A match in a hand-built position. Players a, b, c… sit in that order (so with two
 * players a is red and b is yellow); it's `a`'s turn unless `turn` says otherwise.
 * Tokens not listed stay in the yard. Passing `dice` puts the match in the `move`
 * phase with that roll, as if the player had just rolled it.
 */
export function position(
  opts: {
    players?: number;
    tokens?: Record<string, number[]>;
    turn?: number;
    dice?: number;
    sixesInRow?: number;
    rules?: Partial<LudoRules>;
  } = {},
): LudoState {
  const count = opts.players ?? Math.max(2, Object.keys(opts.tokens ?? {}).length);
  const { state } = createMatch({ players: players(count), seed: 1, rules: opts.rules });
  const tokens = { ...state.tokens };
  for (const [id, t] of Object.entries(opts.tokens ?? {})) {
    tokens[id] = [...t, -1, -1, -1, -1].slice(0, 4);
  }
  return {
    ...state,
    tokens,
    turn: opts.turn ?? 0,
    phase: opts.dice === undefined ? 'roll' : 'move',
    dice: opts.dice ?? null,
    sixesInRow: opts.sixesInRow ?? (opts.dice === 6 ? 1 : 0),
  };
}

/**
 * The progress at which a token of `colour` stands on absolute main-track `square`,
 * so tests can place tokens by square instead of hard-coding the board's offsets.
 */
export function progressOn(colour: Colour, square: number): number {
  const progress = (square - START_OFFSET[colour] + TRACK_LENGTH) % TRACK_LENGTH;
  if (progress > LAST_TRACK_PROGRESS) throw new Error(`${colour} never stands on ${square}`);
  return progress;
}

/** Returns `state` with its RNG set so that the next roll comes up `value`. */
export function rigNextRoll(state: LudoState, value: number): LudoState {
  for (let rng = 0; ; rng++) {
    if (rollDie(rng)[0] === value) return { ...state, rng };
  }
}

/** Rigs the next roll to `value`, then rolls for the current player (which must succeed). */
export function rollAs(state: LudoState, value: number) {
  const rigged = rigNextRoll(state, value);
  return ok(rigged, { type: 'roll', playerId: rigged.players[rigged.turn]!.id });
}

/** Applies an action that must succeed. */
export function ok(
  state: LudoState,
  action: LudoAction,
): { state: LudoState; events: LudoEvent[] } {
  const result = applyAction(state, action);
  if (!result.ok) throw new Error(`Expected ${action.type} to succeed, got ${result.error}`);
  return result;
}

/** Applies an action that must fail with `error`. */
export function rejects(state: LudoState, action: LudoAction, error: string) {
  const result = applyAction(state, action);
  expect(result.ok ? 'ok' : result.error).toBe(error);
}

export function turnOf(state: LudoState): string {
  return state.players[state.turn]!.id;
}

export function types(events: LudoEvent[]): string[] {
  return events.map((e) => e.type);
}
