import {
  absoluteSquare,
  BASE,
  destination,
  HOME_COLUMN_START,
  HOME_PROGRESS,
  isSafeSquare,
  LAST_TRACK_PROGRESS,
  movableTokens,
  TRACK_LENGTH,
} from './board';
import type { LudoAction, LudoState, PlayerId, TokenIndex } from './state';

export type BotLevel = 'easy' | 'normal' | 'hard';

/**
 * Picks a bot's next action. Returns null when it isn't the bot's turn or the match
 * is over. `random` must return floats in [0, 1); pass a seeded one for repeatable games.
 */
export function chooseBotAction(
  state: LudoState,
  playerId: PlayerId,
  level: BotLevel,
  random: () => number,
): LudoAction | null {
  if (state.status !== 'playing' || state.players[state.turn]?.id !== playerId) return null;
  if (state.phase === 'roll' || state.dice === null) return { type: 'roll', playerId };
  const moves = movableTokens(state.tokens[playerId] ?? [], state.dice);
  if (moves.length === 0) return null;
  return { type: 'move', playerId, token: chooseMove(state, playerId, moves, level, random) };
}

/** Picks one of `moves` (non-empty) for `playerId`, who has rolled `state.dice`. */
export function chooseMove(
  state: LudoState,
  playerId: PlayerId,
  moves: readonly TokenIndex[],
  level: BotLevel,
  random: () => number,
): TokenIndex {
  if (level === 'easy') return moves[Math.floor(random() * moves.length)]!;
  const options = moves.map((token) => describeMove(state, playerId, token));
  const score = level === 'hard' ? hardScore : normalScore;
  let best = options[0]!;
  let bestScore = -Infinity;
  for (const option of options) {
    const s = score(option) + (level === 'hard' ? random() * 0.01 : 0);
    if (s > bestScore) {
      bestScore = s;
      best = option;
    }
  }
  return best.token;
}

// ---------------------------------------------------------------------------
// Move analysis
// ---------------------------------------------------------------------------

type MoveInfo = {
  token: TokenIndex;
  from: number;
  to: number;
  /** Progress of each opponent token this move would capture. */
  victims: number[];
  finishes: boolean;
  leavesBase: boolean;
  entersHomeColumn: boolean;
  /** Lands somewhere it can't be captured: a safe square, the home column, or home. */
  landsSafe: boolean;
  /** Opponent tokens that could hit this token where it stands now, and where it lands. */
  dangerBefore: number;
  dangerAfter: number;
};

function describeMove(state: LudoState, playerId: PlayerId, token: TokenIndex): MoveInfo {
  const colour = state.players.find((p) => p.id === playerId)!.colour;
  const from = state.tokens[playerId]![token]!;
  const to = destination(from, state.dice!)!;
  const fromSquare = absoluteSquare(colour, from);
  const toSquare = absoluteSquare(colour, to);

  const victims: number[] = [];
  if (toSquare !== null && !isSafeSquare(toSquare)) {
    for (const p of state.players) {
      if (p.id === playerId) continue;
      for (const progress of state.tokens[p.id]!) {
        if (absoluteSquare(p.colour, progress) === toSquare) victims.push(progress);
      }
    }
  }

  return {
    token,
    from,
    to,
    victims,
    finishes: to === HOME_PROGRESS,
    leavesBase: from === BASE,
    entersHomeColumn: from <= LAST_TRACK_PROGRESS && to >= HOME_COLUMN_START,
    landsSafe: toSquare === null || isSafeSquare(toSquare),
    dangerBefore: threatsTo(state, playerId, fromSquare, null),
    dangerAfter: threatsTo(state, playerId, toSquare, toSquare),
  };
}

/**
 * How many opponent tokens could land on `square` with their next roll (1–6 squares
 * behind it, and not about to turn off into their own home column). Yard tokens never
 * count: they come out onto a start square, which is safe. Tokens on `ignoreSquare`
 * are about to be captured, so they don't count either.
 */
function threatsTo(
  state: LudoState,
  playerId: PlayerId,
  square: number | null,
  ignoreSquare: number | null,
): number {
  if (square === null || isSafeSquare(square)) return 0;
  let count = 0;
  for (const p of state.players) {
    if (p.id === playerId) continue;
    for (const progress of state.tokens[p.id]!) {
      const at = absoluteSquare(p.colour, progress);
      if (at === null || at === ignoreSquare) continue;
      const distance = (square - at + TRACK_LENGTH) % TRACK_LENGTH;
      if (distance >= 1 && distance <= 6 && progress + distance <= LAST_TRACK_PROGRESS) count++;
    }
  }
  return count;
}

/**
 * Fixed priorities: capture, then finish, then leave the yard, then reach safety,
 * then escape danger. Ties (and everything else) go to the token furthest along.
 */
function normalScore(m: MoveInfo): number {
  let tier = 0;
  if (m.victims.length > 0) tier = 5;
  else if (m.finishes) tier = 4;
  else if (m.leavesBase) tier = 3;
  else if (m.landsSafe) tier = 2;
  else if (m.dangerBefore > 0 && m.dangerAfter === 0) tier = 1;
  // `from` is -1..55, so the tier always dominates; later tokens win exact ties
  // only if strictly better, keeping the lowest index first.
  return tier * 100 + m.from;
}

/**
 * Weighs captures, safety and progress against each other. The weights were tuned
 * by simulation: against the normal bot it wins about 58% of two-player games and
 * about 31% of four-player games (25% would be even).
 */
function hardScore(m: MoveInfo): number {
  let score = m.to - Math.max(m.from, 0); // Progress made.
  score += m.from * 0.4; // Push runners on: they are closer to safety and home.
  for (const victim of m.victims) score += 60 + victim; // Sending back a runner hurts more.
  if (m.finishes) score += 45;
  if (m.leavesBase) score += 40;
  if (m.entersHomeColumn) score += 18;
  if (m.landsSafe && !m.entersHomeColumn && !m.finishes) score += 8;
  // Leaving a threatened square saves the progress at risk; landing under threat risks it.
  if (m.dangerBefore > 0 && m.from >= 0) score += (5 + m.from * 0.3) * Math.min(m.dangerBefore, 2);
  if (m.dangerAfter > 0) score -= (6 + m.to * 0.3) * Math.min(m.dangerAfter, 2);
  return score;
}
