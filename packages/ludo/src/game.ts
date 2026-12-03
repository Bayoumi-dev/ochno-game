import { nextRandom, type RngState } from '@ochno/engine';

import {
  absoluteSquare,
  BASE,
  coloursFor,
  destination,
  HOME_PROGRESS,
  isSafeSquare,
  movableTokens,
  TOKENS_PER_PLAYER,
} from './board';
import { chooseMove } from './bots';
import {
  DEFAULT_LUDO_RULES,
  MAX_LUDO_PLAYERS,
  MIN_LUDO_PLAYERS,
  type ExtraRollReason,
  type LudoAction,
  type LudoActionResult,
  type LudoErrorCode,
  type LudoEvent,
  type LudoRules,
  type LudoState,
  type PlayerId,
  type TokenIndex,
} from './state';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type CreateLudoMatchOptions = {
  /** Seat order. Colours are assigned from it: 2 players get red and yellow. */
  players: { id: PlayerId; name: string }[];
  /** Any integer. The same seed and actions always produce the same match. */
  seed: number;
  rules?: Partial<LudoRules>;
};

/** Sets up a match with every token in its yard. The seed picks who rolls first. */
export function createMatch({ players, seed, rules }: CreateLudoMatchOptions): {
  state: LudoState;
  events: LudoEvent[];
} {
  if (players.length < MIN_LUDO_PLAYERS || players.length > MAX_LUDO_PLAYERS) {
    throw new Error(
      `Ludo needs ${MIN_LUDO_PLAYERS}–${MAX_LUDO_PLAYERS} players, got ${players.length}`,
    );
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new Error('Player ids must be unique');
  }

  const colours = coloursFor(players.length);
  const tokens: Record<PlayerId, number[]> = {};
  for (const p of players) tokens[p.id] = new Array<number>(TOKENS_PER_PLAYER).fill(BASE);

  const [r, rng] = nextRandom(seed | 0);
  const turn = Math.floor(r * players.length);

  const state: LudoState = {
    version: 0,
    rules: { ...DEFAULT_LUDO_RULES, ...rules },
    players: players.map((p, i) => ({ id: p.id, name: p.name, colour: colours[i]! })),
    tokens,
    turn,
    phase: 'roll',
    dice: null,
    sixesInRow: 0,
    status: 'playing',
    winner: null,
    ranking: [],
    out: [],
    rng,
  };
  return { state, events: [{ type: 'turnStarted', playerId: idAt(state, turn) }] };
}

/**
 * The game reducer: validates `action` against `state` and returns the next state
 * plus the events that happened, in order. Never mutates `state` and never throws
 * on a bad action; it returns an error code instead.
 */
export function applyAction(state: LudoState, action: LudoAction): LudoActionResult {
  const d: Draft = { s: cloneState(state), events: [] };
  const error = reduce(d, action);
  if (error) return { ok: false, error };
  d.s.version = state.version + 1;
  return { ok: true, state: d.s, events: d.events };
}

export function currentPlayerId(state: LudoState): PlayerId {
  return idAt(state, state.turn);
}

/** Token indices the current player may move with the rolled die (empty outside `move`). */
export function legalMoves(state: LudoState): TokenIndex[] {
  if (state.status !== 'playing' || state.phase !== 'move' || state.dice === null) return [];
  return movableTokens(state.tokens[currentPlayerId(state)] ?? [], state.dice);
}

/**
 * The move the server makes for a player whose turn timer runs out: roll, or move
 * the token the normal bot would pick.
 */
export function timeoutAction(state: LudoState): LudoAction {
  const playerId = currentPlayerId(state);
  const moves = legalMoves(state);
  if (state.phase === 'roll' || moves.length === 0) return { type: 'roll', playerId };
  return { type: 'move', playerId, token: chooseMove(state, playerId, moves, 'normal', () => 0) };
}

/**
 * A player's final place (1 = winner). Players who got home rank in that order; players
 * still racing when the match ended share the next place; players who left come last,
 * the first to leave in last place.
 */
export function placementOf(state: LudoState, playerId: PlayerId): number {
  const ranked = state.ranking.indexOf(playerId);
  if (ranked >= 0) return ranked + 1;
  const left = state.out.indexOf(playerId);
  if (left >= 0) return state.players.length - left;
  return state.ranking.length + 1;
}

/** Rolls a six-sided die with the seeded RNG. */
export function rollDie(rng: RngState): [number, RngState] {
  const [r, next] = nextRandom(rng);
  return [Math.floor(r * 6) + 1, next];
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

type Draft = { s: LudoState; events: LudoEvent[] };

function reduce(d: Draft, action: LudoAction): LudoErrorCode | null {
  const { s } = d;
  if (s.status !== 'playing') return 'notPlaying';
  const seat = s.players.findIndex((p) => p.id === action.playerId);
  if (seat < 0 || s.out.includes(action.playerId)) return 'unknownPlayer';
  if (action.type === 'forfeit') {
    forfeit(d, action.playerId);
    return null;
  }
  if (seat !== s.turn) return 'notYourTurn';

  if (action.type === 'roll') {
    if (s.phase !== 'roll') return 'mustMove';
    roll(d, action.playerId);
    return null;
  }
  if (s.phase !== 'move') return 'mustRoll';
  if (!legalMoves(s).includes(action.token)) return 'illegalMove';
  move(d, action.playerId, action.token);
  return null;
}

function roll(d: Draft, playerId: PlayerId) {
  const { s } = d;
  let value: number;
  [value, s.rng] = rollDie(s.rng);
  d.events.push({ type: 'rolled', playerId, value });
  s.sixesInRow = value === 6 ? s.sixesInRow + 1 : 0;

  if (s.sixesInRow >= 3) {
    d.events.push({ type: 'turnPassed', playerId, reason: 'threeSixes' });
    nextTurn(d);
    return;
  }
  if (movableTokens(s.tokens[playerId]!, value).length === 0) {
    d.events.push({ type: 'turnPassed', playerId, reason: 'noMoves' });
    nextTurn(d);
    return;
  }
  s.phase = 'move';
  s.dice = value;
}

function move(d: Draft, playerId: PlayerId, token: TokenIndex) {
  const { s } = d;
  const die = s.dice!;
  const mine = s.tokens[playerId]!;
  const from = mine[token]!;
  const to = destination(from, die)!;
  mine[token] = to;
  d.events.push({ type: 'moved', playerId, token, from, to });

  // Capture: every opponent token on an unsafe landing square goes back to its yard.
  let captured = false;
  const colour = colourOf(s, playerId);
  const square = absoluteSquare(colour, to);
  if (square !== null && !isSafeSquare(square)) {
    for (const other of s.players) {
      if (other.id === playerId) continue;
      const theirs = s.tokens[other.id]!;
      theirs.forEach((progress, i) => {
        if (absoluteSquare(other.colour, progress) !== square) return;
        theirs[i] = BASE;
        captured = true;
        d.events.push({
          type: 'captured',
          playerId,
          targetId: other.id,
          token: i as TokenIndex,
        });
      });
    }
  }

  const reachedHome = to === HOME_PROGRESS;
  if (reachedHome) d.events.push({ type: 'tokenHome', playerId, token });

  if (mine.filter((p) => p === HOME_PROGRESS).length >= s.rules.goal) {
    finishPlayer(d, playerId);
    if (s.status === 'playing') nextTurn(d);
    return;
  }

  const bonus: ExtraRollReason | null = captured
    ? 'capture'
    : reachedHome
      ? 'home'
      : die === 6
        ? 'six'
        : null;
  if (bonus) {
    s.phase = 'roll';
    s.dice = null;
    d.events.push({ type: 'extraRoll', playerId, reason: bonus });
    return;
  }
  nextTurn(d);
}

function finishPlayer(d: Draft, playerId: PlayerId) {
  const { s } = d;
  s.ranking.push(playerId);
  d.events.push({ type: 'playerFinished', playerId, place: s.ranking.length });

  const remaining = racing(s);
  if (s.rules.firstWinsOnly || remaining.length <= 1) {
    // The last player left takes the last place.
    if (!s.rules.firstWinsOnly) for (const p of remaining) s.ranking.push(p.id);
    endMatch(d);
  }
}

/**
 * The player leaves: their tokens go back to the yard (captures can't touch them there),
 * they are skipped from then on, and if it was their turn the next player starts a fresh
 * turn (roll phase, no dice). When one player is left racing, the match ends: that player
 * is added to `ranking` and the winner is `ranking[0]` (the last player standing, unless
 * someone already got home with `firstWinsOnly` off).
 */
function forfeit(d: Draft, playerId: PlayerId) {
  const { s } = d;
  const theirTurn = idAt(s, s.turn) === playerId;
  s.out.push(playerId);
  if (!s.ranking.includes(playerId)) s.tokens[playerId] = s.tokens[playerId]!.map(() => BASE);
  d.events.push({ type: 'playerLeft', playerId });

  const remaining = racing(s);
  if (remaining.length <= 1) {
    for (const p of remaining) s.ranking.push(p.id);
    endMatch(d);
    return;
  }
  if (theirTurn) nextTurn(d);
}

function endMatch(d: Draft) {
  const { s } = d;
  s.status = 'over';
  s.phase = 'roll';
  s.dice = null;
  s.sixesInRow = 0;
  s.winner = s.ranking[0]!;
  d.events.push({ type: 'matchWon', playerId: s.winner, ranking: s.ranking.slice() });
}

/** Players still bringing tokens home: not finished and not gone. */
function racing(s: LudoState) {
  return s.players.filter((p) => !s.ranking.includes(p.id) && !s.out.includes(p.id));
}

/** Hands the turn to the next player (clockwise) who is still racing. */
function nextTurn(d: Draft) {
  const { s } = d;
  const n = s.players.length;
  let seat = s.turn;
  for (let i = 0; i < n; i++) {
    seat = (seat + 1) % n;
    const id = idAt(s, seat);
    if (!s.ranking.includes(id) && !s.out.includes(id)) break;
  }
  s.turn = seat;
  s.phase = 'roll';
  s.dice = null;
  s.sixesInRow = 0;
  d.events.push({ type: 'turnStarted', playerId: idAt(s, seat) });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function idAt(s: LudoState, seat: number): PlayerId {
  const player = s.players[seat];
  if (!player) throw new Error(`No player at seat ${seat}`);
  return player.id;
}

function colourOf(s: LudoState, id: PlayerId) {
  return s.players.find((p) => p.id === id)!.colour;
}

function cloneState(s: LudoState): LudoState {
  const tokens: Record<PlayerId, number[]> = {};
  for (const id of Object.keys(s.tokens)) tokens[id] = s.tokens[id]!.slice();
  return {
    ...s,
    rules: { ...s.rules },
    players: s.players.map((p) => ({ ...p })),
    tokens,
    ranking: s.ranking.slice(),
    out: s.out.slice(),
  };
}
