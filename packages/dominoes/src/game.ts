import { shuffle } from '@ochno/engine';

import { chooseMove } from './bots';
import { currentPlayerId, duty, endsFor, endsTotal, openEnds } from './chain';
import {
  DEFAULT_DOMINO_RULES,
  HAND_SIZE,
  MAX_DOMINO_PLAYERS,
  MIN_DOMINO_PLAYERS,
  type DominoAction,
  type DominoActionResult,
  type DominoErrorCode,
  type DominoEvent,
  type DominoRules,
  type DominoState,
  type DominoView,
  type End,
  type PlayerId,
  type RoundReason,
} from './state';
import { ALL_TILES, isDouble, otherEnd, pipsIn, pipsOf, numbersOf, type Tile } from './tiles';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type CreateDominoMatchOptions = {
  players: { id: PlayerId; name: string }[];
  /** Any integer. The same seed and actions always produce the same match. */
  seed: number;
  rules?: Partial<DominoRules>;
};

/** Deals the first round. The highest double (or heaviest tile) is put down by the rules. */
export function createMatch({ players, seed, rules }: CreateDominoMatchOptions): {
  state: DominoState;
  events: DominoEvent[];
} {
  if (players.length < MIN_DOMINO_PLAYERS || players.length > MAX_DOMINO_PLAYERS) {
    throw new Error(
      `Dominoes need ${MIN_DOMINO_PLAYERS}–${MAX_DOMINO_PLAYERS} players, got ${players.length}`,
    );
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new Error('Player ids must be unique');
  }
  const state: DominoState = {
    version: 0,
    rules: { ...DEFAULT_DOMINO_RULES, ...rules },
    players: players.map(({ id, name }) => ({ id, name })),
    hands: {},
    pile: [],
    chain: [],
    first: 0,
    turn: 0,
    passes: 0,
    status: 'playing',
    round: 0,
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    lacks: {},
    out: [],
    winner: null,
    lastRound: null,
    rng: seed | 0,
  };
  const d: Draft = { s: state, events: [] };
  dealRound(d);
  return { state, events: d.events };
}

/**
 * The game reducer: validates `action` against `state` and returns the next state plus the
 * events that happened, in order. Never mutates `state` and never throws on a bad action.
 */
export function applyAction(state: DominoState, action: DominoAction): DominoActionResult {
  const d: Draft = { s: cloneState(state), events: [] };
  const error = reduce(d, action);
  if (error) return { ok: false, error };
  d.s.version = state.version + 1;
  return { ok: true, state: d.s, events: d.events };
}

/** The move the server makes for a player whose turn timer runs out. */
export function timeoutAction(state: DominoState): DominoAction {
  const playerId = currentPlayerId(state);
  return chooseMove(state, playerId, 'normal', () => 0);
}

/** Everything `playerId` may see. */
export function viewFor(state: DominoState, playerId: PlayerId): DominoView {
  return {
    version: state.version,
    rules: state.rules,
    you: playerId,
    players: state.players.map(({ id, name }) => ({ id, name, count: state.hands[id]!.length })),
    hand: state.hands[playerId] ?? [],
    pile: state.pile.length,
    chain: state.chain,
    first: state.first,
    turn: state.turn,
    status: state.status,
    round: state.round,
    scores: state.scores,
    out: state.out,
    winner: state.winner,
    lastRound: state.lastRound,
  };
}

/** The events as `playerId` may see them: which tile somebody drew is theirs alone. */
export function eventsFor(events: readonly DominoEvent[], playerId: PlayerId): DominoEvent[] {
  return events.map((e) =>
    e.type === 'drew' && e.playerId !== playerId ? { ...e, tile: null } : e,
  );
}

/**
 * A player's final place (1 = winner): by score, then by the fewest dots left in hand;
 * players who left come last, the first to leave in last place.
 */
export function placementOf(state: DominoState, playerId: PlayerId): number {
  const left = state.out.indexOf(playerId);
  if (left >= 0) return state.players.length - left;
  const order = state.players
    .filter((p) => !state.out.includes(p.id))
    .sort((a, b) => {
      if (a.id === state.winner) return -1;
      if (b.id === state.winner) return 1;
      return (
        state.scores[b.id]! - state.scores[a.id]! ||
        pipsIn(state.hands[a.id]!) - pipsIn(state.hands[b.id]!)
      );
    });
  return order.findIndex((p) => p.id === playerId) + 1;
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

type Draft = { s: DominoState; events: DominoEvent[] };

function cloneState(s: DominoState): DominoState {
  return {
    ...s,
    hands: Object.fromEntries(Object.entries(s.hands).map(([id, h]) => [id, h.slice()])),
    lacks: Object.fromEntries(Object.entries(s.lacks).map(([id, n]) => [id, n.slice()])),
    scores: { ...s.scores },
    pile: s.pile.slice(),
    chain: s.chain.slice(),
    out: s.out.slice(),
  };
}

function reduce(d: Draft, action: DominoAction): DominoErrorCode | null {
  const { s } = d;
  if (action.type === 'nextRound') {
    if (s.status !== 'roundOver') return 'roundNotOver';
    dealRound(d);
    return null;
  }
  if (!s.players.some((p) => p.id === action.playerId)) return 'unknownPlayer';
  if (action.type === 'forfeit') return forfeit(d, action.playerId);
  if (s.status !== 'playing') return 'notPlaying';
  if (currentPlayerId(s) !== action.playerId) return 'notYourTurn';

  const hand = s.hands[action.playerId]!;
  const must = duty(s.chain, hand, s.pile.length, s.rules);
  switch (action.type) {
    case 'play': {
      if (!hand.includes(action.tile)) return 'tileNotInHand';
      const ends = endsFor(s.chain, action.tile);
      const { left, right } = openEnds(s.chain);
      // The same number at both ends: either side is the same choice.
      const fits = ends.includes(action.end) || (ends.length > 0 && left === right);
      if (!fits) return 'illegalTile';
      playTile(d, action.playerId, action.tile, action.end);
      return null;
    }
    case 'draw': {
      if (must === 'play') return 'mustPlay';
      if (must === 'pass') return 'nothingToDraw';
      const tile = s.pile.pop()!;
      hand.push(tile);
      // Whatever they lacked, they may have it now.
      s.lacks[action.playerId] = [];
      d.events.push({ type: 'drew', playerId: action.playerId, tile });
      return null;
    }
    case 'pass': {
      if (must === 'play') return 'mustPlay';
      if (must === 'draw') return 'mustDraw';
      const { left, right } = openEnds(s.chain);
      s.lacks[action.playerId] = [...new Set([...s.lacks[action.playerId]!, left, right])];
      s.passes++;
      d.events.push({ type: 'passed', playerId: action.playerId });
      if (s.passes >= active(s).length) blocked(d);
      else nextTurn(d);
      return null;
    }
  }
}

function active(s: DominoState) {
  return s.players.filter((p) => !s.out.includes(p.id));
}

/** Shuffles, deals seven each, and puts the highest double (or heaviest tile) down. */
function dealRound(d: Draft) {
  const { s } = d;
  const [deck, rng] = shuffle(ALL_TILES, s.rng);
  s.rng = rng;
  s.round++;
  s.status = 'playing';
  s.passes = 0;
  s.lastRound = null;
  for (const p of s.players) {
    s.hands[p.id] = s.out.includes(p.id) ? [] : deck.splice(0, HAND_SIZE);
    s.lacks[p.id] = [];
  }
  s.pile = deck;
  d.events.push({ type: 'roundStarted', round: s.round });

  let opener = -1;
  let opening: Tile = '';
  let best = -1;
  s.players.forEach((p, seat) => {
    for (const tile of s.hands[p.id]!) {
      const weight = (isDouble(tile) ? 100 : 0) + pipsOf(tile) + numbersOf(tile)[1] / 10;
      if (weight > best) [best, opener, opening] = [weight, seat, tile];
    }
  });
  const playerId = s.players[opener]!.id;
  s.turn = opener;
  s.hands[playerId] = s.hands[playerId]!.filter((tile) => tile !== opening);
  const [left, right] = numbersOf(opening);
  s.chain = [{ tile: opening, left, right }];
  s.first = 0;
  const points = scoreEnds(s, playerId);
  d.events.push({ type: 'played', playerId, tile: opening, end: 'right', opening: true, points });
  nextTurn(d);
}

function playTile(d: Draft, playerId: PlayerId, tile: Tile, end: End) {
  const { s } = d;
  s.hands[playerId] = s.hands[playerId]!.filter((other) => other !== tile);
  const { left, right } = openEnds(s.chain);
  if (end === 'left') {
    s.chain.unshift({ tile, left: otherEnd(tile, left), right: left });
    s.first++;
  } else {
    s.chain.push({ tile, left: right, right: otherEnd(tile, right) });
  }
  s.passes = 0;
  const points = scoreEnds(s, playerId);
  d.events.push({ type: 'played', playerId, tile, end, opening: false, points });
  if (s.hands[playerId]!.length === 0) endRound(d, playerId, 'out');
  else nextTurn(d);
}

/** At fives, the open ends score when they add up to a multiple of five. */
function scoreEnds(s: DominoState, playerId: PlayerId): number {
  if (s.rules.mode !== 'fives') return 0;
  const total = endsTotal(s.chain);
  if (total === 0 || total % 5 !== 0) return 0;
  s.scores[playerId]! += total;
  return total;
}

function nextTurn(d: Draft) {
  const { s } = d;
  do s.turn = (s.turn + 1) % s.players.length;
  while (s.out.includes(currentPlayerId(s)));
  d.events.push({ type: 'turnStarted', playerId: currentPlayerId(s) });
}

/** Nobody can move: the lightest hand wins, then the one with fewer tiles, then turn order. */
function blocked(d: Draft) {
  const { s } = d;
  const n = s.players.length;
  const order = active(s)
    .map((p) => ({ id: p.id, after: (s.players.indexOf(p) - s.turn - 1 + n) % n }))
    .sort(
      (a, b) =>
        pipsIn(s.hands[a.id]!) - pipsIn(s.hands[b.id]!) ||
        s.hands[a.id]!.length - s.hands[b.id]!.length ||
        a.after - b.after,
    );
  endRound(d, order[0]!.id, 'blocked');
}

function endRound(d: Draft, winner: PlayerId, reason: RoundReason) {
  const { s } = d;
  const others = active(s).filter((p) => p.id !== winner);
  const held = others.reduce((sum, p) => sum + pipsIn(s.hands[p.id]!), 0);
  let points = Math.max(0, held - pipsIn(s.hands[winner]!));
  if (s.rules.mode === 'fives') points = Math.round(points / 5) * 5;
  s.scores[winner]! += points;
  s.lastRound = {
    winner,
    reason,
    points,
    hands: Object.fromEntries(active(s).map((p) => [p.id, s.hands[p.id]!.slice()])),
  };
  d.events.push({ type: 'roundWon', playerId: winner, reason, points });

  const best = active(s).reduce((a, b) =>
    s.scores[b.id]! > s.scores[a.id]! || (s.scores[b.id] === s.scores[a.id] && b.id === winner)
      ? b
      : a,
  );
  // One round: at fives the best score wins it, else whoever won the round.
  if (s.rules.target === 0) endMatch(d, s.rules.mode === 'fives' ? best.id : winner);
  else if (s.scores[best.id]! >= s.rules.target) endMatch(d, best.id);
  else s.status = 'roundOver';
}

function endMatch(d: Draft, winner: PlayerId) {
  d.s.status = 'over';
  d.s.winner = winner;
  d.events.push({ type: 'matchWon', playerId: winner });
}

/** A player leaves: their tiles leave the game, and their turns are skipped. */
function forfeit(d: Draft, playerId: PlayerId): DominoErrorCode | null {
  const { s } = d;
  if (s.status === 'over') return 'notPlaying';
  if (s.out.includes(playerId)) return null;
  const theirTurn = s.status === 'playing' && currentPlayerId(s) === playerId;
  s.out.push(playerId);
  s.hands[playerId] = [];
  d.events.push({ type: 'playerLeft', playerId });
  const left = active(s);
  if (left.length === 1) {
    endMatch(d, left[0]!.id);
    return null;
  }
  // Passes counted towards a block may have been theirs: everyone gets another go.
  s.passes = 0;
  if (theirTurn) nextTurn(d);
  return null;
}
