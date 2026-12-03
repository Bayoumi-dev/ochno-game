import { currentPlayerId, duty, endsFor, endsTotal, openEnds, playableTiles } from './chain';
import type { DominoAction, DominoState, End, Placed, PlayerId } from './state';
import { hasNumber, isDouble, otherEnd, pipsOf, type Tile } from './tiles';

export type BotLevel = 'easy' | 'normal' | 'hard';

/**
 * Picks a bot's next action, from its own tiles and what everyone can see. Returns null when
 * it isn't the bot's turn. `random` must return floats in [0, 1).
 */
export function chooseBotAction(
  state: DominoState,
  playerId: PlayerId,
  level: BotLevel,
  random: () => number,
): DominoAction | null {
  if (state.status !== 'playing' || currentPlayerId(state) !== playerId) return null;
  return chooseMove(state, playerId, level, random);
}

export function chooseMove(
  state: DominoState,
  playerId: PlayerId,
  level: BotLevel,
  random: () => number,
): DominoAction {
  const hand = state.hands[playerId]!;
  const must = duty(state.chain, hand, state.pile.length, state.rules);
  if (must !== 'play') return { type: must, playerId };

  const options = playableTiles(state.chain, hand).flatMap((tile) =>
    endsFor(state.chain, tile).map((end) => ({ tile, end })),
  );
  const pick =
    level === 'easy'
      ? options[Math.floor(random() * options.length)]!
      : best(options, (o) => score(state, playerId, o, level) + random() * 0.01);
  return { type: 'play', playerId, tile: pick.tile, end: pick.end };
}

type Option = { tile: Tile; end: End };

function best<T>(items: readonly T[], value: (item: T) => number): T {
  let top: T = items[0]!;
  let most = -Infinity;
  for (const item of items) {
    const v = value(item);
    if (v > most) [most, top] = [v, item];
  }
  return top;
}

/** The chain after a move, as far as the bot needs it. */
function chainAfter(state: DominoState, { tile, end }: Option): Placed[] {
  const { left, right } = openEnds(state.chain);
  return end === 'left'
    ? [{ tile, left: otherEnd(tile, left), right: left }, ...state.chain]
    : [...state.chain, { tile, left: right, right: otherEnd(tile, right) }];
}

function score(
  state: DominoState,
  playerId: PlayerId,
  option: Option,
  level: 'normal' | 'hard',
): number {
  const hand = state.hands[playerId]!;
  const after = chainAfter(state, option);
  // Heavy tiles and doubles are the ones to get rid of.
  let value = pipsOf(option.tile) + (isDouble(option.tile) ? 4 : 0);
  if (state.rules.mode === 'fives') {
    const total = endsTotal(after);
    if (total % 5 === 0) value += total * 3;
  }
  if (level === 'normal') return value;

  const rest = hand.filter((tile) => tile !== option.tile);
  if (rest.length === 0) return value + 1000;
  const { left, right } = openEnds(after);
  // Keep able to play next time, with as many different numbers as possible.
  const follow = rest.filter((t) => hasNumber(t, left) || hasNumber(t, right)).length;
  value = value * 0.55 + follow * 3.2;
  const numbers = new Set(rest.flatMap((t) => [Number(t[0]), Number(t[1])]));
  value += numbers.size * 0.8;

  // Leave ends the others have shown they don't have, the next player most of all.
  const n = state.players.length;
  const seat = state.players.findIndex((p) => p.id === playerId);
  let weight = 1;
  for (let i = 1; i < n; i++) {
    const other = state.players[(seat + i) % n]!;
    if (state.out.includes(other.id)) continue;
    const lacks = state.lacks[other.id] ?? [];
    const close = state.hands[other.id]!.length <= 2 ? 1.8 : 1;
    if (lacks.includes(left)) value += 3.5 * weight * close;
    if (lacks.includes(right)) value += 3.5 * weight * close;
    weight *= 0.5;
  }
  // Ends whose tiles are mostly on the table or in hand are hard for the others to match.
  for (const end of new Set([left, right])) {
    const gone =
      after.filter((p) => hasNumber(p.tile, end)).length +
      rest.filter((t) => hasNumber(t, end)).length;
    value += gone * 0.45;
  }
  return value;
}
