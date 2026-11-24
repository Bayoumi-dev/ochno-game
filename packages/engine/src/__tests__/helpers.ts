import { expect } from 'vitest';

import {
  applyAction,
  createMatch,
  type Action,
  type ActionKind,
  type Card,
  type GameEvent,
  type GameState,
  type NumberValue,
  type RoundState,
  type Rules,
  type Suit,
} from '../index';

let uid = 0;
/** Number card with a unique id. */
export const num = (suit: Suit, value: NumberValue): Card => ({
  id: `t-${suit}-${value}-${uid++}`,
  kind: 'number',
  suit,
  value,
});
export const act = (suit: Suit, kind: ActionKind): Card => ({
  id: `t-${suit}-${kind}-${uid++}`,
  kind,
  suit,
});
export const wild = (): Card => ({ id: `t-wild-${uid++}`, kind: 'wild' });
export const wild4 = (): Card => ({ id: `t-wild4-${uid++}`, kind: 'wildDrawFour' });

export const PLAYERS = ['a', 'b', 'c', 'd'];

/**
 * A match in a hand-built position. Players a, b, c… sit in that order; it's `a`'s turn
 * unless `round.turn` says otherwise. The discard pile defaults to a single Moss 5.
 */
export function table(
  round: Partial<RoundState> & { hands: Record<string, Card[]> },
  opts: { players?: number; rules?: Partial<Rules> } = {},
): GameState {
  const ids = PLAYERS.slice(0, opts.players ?? Object.keys(round.hands).length);
  const { state } = createMatch({
    players: ids.map((id) => ({ id, name: id.toUpperCase() })),
    seed: 1,
    rules: opts.rules,
  });
  const discardPile = round.discardPile ?? [num('moss', 5)];
  const top = discardPile[discardPile.length - 1]!;
  return {
    ...state,
    round: {
      ...state.round,
      dealer: ids.length - 1,
      turn: 0,
      direction: 1,
      pendingDraw: 0,
      drawnCardId: null,
      ochnoCalled: [],
      ochnoVulnerable: null,
      drawPile: [],
      currentSuit: 'suit' in top ? top.suit : 'moss',
      ...round,
      discardPile,
    },
  };
}

/** Applies an action that must succeed. */
export function ok(state: GameState, action: Action): { state: GameState; events: GameEvent[] } {
  const result = applyAction(state, action);
  if (!result.ok) throw new Error(`Expected ${action.type} to succeed, got ${result.error}`);
  return result;
}

/** Applies an action that must fail with `error`. */
export function rejects(state: GameState, action: Action, error: string) {
  const result = applyAction(state, action);
  expect(result.ok ? 'ok' : result.error).toBe(error);
}

export function turnOf(state: GameState): string {
  return state.players[state.round.turn]!.id;
}

export function handOf(state: GameState, id: string): Card[] {
  return state.round.hands[id] ?? [];
}
