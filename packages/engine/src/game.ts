import { createDeck } from './deck';
import { nextRandom, shuffle } from './rng';
import { canPlay, drawPenalty, handPoints, type TableState } from './rules';
import {
  DEFAULT_RULES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type Action,
  type ActionResult,
  type DrawReason,
  type GameErrorCode,
  type GameEvent,
  type GameState,
  type Player,
  type PlayerId,
  type RoundState,
  type Rules,
} from './state';
import { isWild, type Card } from './types';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export type CreateMatchOptions = {
  players: Player[];
  /** Any integer. The same seed and actions always produce the same match. */
  seed: number;
  rules?: Partial<Rules>;
};

/** Sets up a match and deals the first round. */
export function createMatch({ players, seed, rules }: CreateMatchOptions): {
  state: GameState;
  events: GameEvent[];
} {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`Ochno needs ${MIN_PLAYERS}–${MAX_PLAYERS} players, got ${players.length}`);
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) {
    throw new Error('Player ids must be unique');
  }

  const [r, rng] = nextRandom(seed | 0);
  const dealer = Math.floor(r * players.length);
  const scores: Record<PlayerId, number> = {};
  for (const p of players) scores[p.id] = 0;

  const draft: Draft = {
    s: {
      version: 0,
      rules: { ...DEFAULT_RULES, ...rules },
      players: players.map((p) => ({ ...p })),
      scores,
      status: 'playing',
      round: emptyRound(),
      rng,
      matchWinner: null,
      out: [],
    },
    events: [],
  };
  startRound(draft, dealer, 1);
  return { state: draft.s, events: draft.events };
}

/**
 * The game reducer: validates `action` against `state` and returns the next state
 * plus the events that happened, in order. Never mutates `state`.
 */
export function applyAction(state: GameState, action: Action): ActionResult {
  const d: Draft = { s: cloneState(state), events: [] };
  const error = reduce(d, action);
  if (error) return { ok: false, error };
  d.s.version = state.version + 1;
  return { ok: true, state: d.s, events: d.events };
}

export function currentPlayerId(state: GameState): PlayerId {
  return idAt(state, state.round.turn);
}

export function topCard(round: RoundState): Card {
  const card = round.discardPile[round.discardPile.length - 1];
  if (!card) throw new Error('Discard pile is empty');
  return card;
}

export function tableOf(round: RoundState): TableState {
  return {
    topCard: topCard(round),
    currentSuit: round.currentSuit,
    pendingDraw: round.pendingDraw,
  };
}

/** The move the server makes for a player whose turn timer runs out. */
export function timeoutAction(state: GameState): Action {
  const playerId = currentPlayerId(state);
  return state.round.drawnCardId ? { type: 'pass', playerId } : { type: 'draw', playerId };
}

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------

type Draft = { s: GameState; events: GameEvent[] };

function reduce(d: Draft, action: Action): GameErrorCode | null {
  const { s } = d;

  if (action.type === 'nextRound') {
    if (s.status !== 'roundOver') return 'roundNotOver';
    startRound(d, step(s, s.round.dealer, 1, 1), s.round.number + 1);
    return null;
  }
  if (action.type === 'forfeit') return forfeit(d, action.playerId);

  if (s.status !== 'playing') return 'notPlaying';
  const seat = seatOf(s, action.playerId);
  if (seat < 0 || s.out.includes(action.playerId)) return 'unknownPlayer';

  switch (action.type) {
    case 'callOchno':
      return callOchno(d, action.playerId);
    case 'catchOchno':
      return catchOchno(d, action.playerId, action.targetId);
    case 'play':
    case 'draw':
    case 'pass': {
      if (seat !== s.round.turn) return 'notYourTurn';
      // Any turn action by someone else closes the window to catch a missed "Ochno!".
      if (s.round.ochnoVulnerable && s.round.ochnoVulnerable !== action.playerId) {
        s.round.ochnoVulnerable = null;
      }
      if (action.type === 'play') return play(d, action.playerId, action.cardId, action.chosenSuit);
      if (action.type === 'draw') return draw(d, action.playerId);
      return pass(d, action.playerId);
    }
  }
}

function play(
  d: Draft,
  playerId: PlayerId,
  cardId: string,
  chosenSuit: Extract<Action, { type: 'play' }>['chosenSuit'],
): GameErrorCode | null {
  const { s } = d;
  const r = s.round;
  const hand = r.hands[playerId] ?? [];
  const index = hand.findIndex((c) => c.id === cardId);
  if (index < 0) return 'cardNotInHand';
  if (r.drawnCardId && r.drawnCardId !== cardId) return 'mustPlayDrawnCardOrPass';

  const card = hand[index] as Card;
  if (!canPlay(card, tableOf(r), s.rules)) return 'illegalCard';
  if (isWild(card) && !chosenSuit) return 'suitRequired';
  if (!isWild(card) && chosenSuit) return 'suitNotAllowed';

  hand.splice(index, 1);
  r.discardPile.push(card);
  r.currentSuit = isWild(card) ? chosenSuit! : card.suit;
  r.drawnCardId = null;
  d.events.push(
    chosenSuit
      ? { type: 'cardPlayed', playerId, card, chosenSuit }
      : { type: 'cardPlayed', playerId, card },
  );

  if (hand.length === 1 && !r.ochnoCalled.includes(playerId)) r.ochnoVulnerable = playerId;

  const penalty = drawPenalty(card);

  // Last card: the next player still takes any draw penalty (it counts for scoring).
  if (hand.length === 0) {
    const owed = penalty + (s.rules.stackDraws ? r.pendingDraw : 0);
    if (owed > 0) drawCards(d, idAt(s, step(s, r.turn, 1)), owed, 'penalty');
    r.pendingDraw = 0;
    endRound(d, playerId);
    return null;
  }

  switch (card.kind) {
    case 'skip':
      skipNext(d);
      break;
    case 'reverse':
      if (activeCount(s) === 2) {
        skipNext(d); // With two players, Reverse works like Skip.
      } else {
        r.direction = r.direction === 1 ? -1 : 1;
        d.events.push({ type: 'directionChanged', direction: r.direction });
        startTurn(d, step(s, r.turn, 1));
      }
      break;
    case 'drawTwo':
    case 'wildDrawFour':
      if (s.rules.stackDraws) {
        r.pendingDraw += penalty;
        startTurn(d, step(s, r.turn, 1));
      } else {
        const victim = idAt(s, step(s, r.turn, 1));
        drawCards(d, victim, penalty, 'penalty');
        skipNext(d);
      }
      break;
    default:
      startTurn(d, step(s, r.turn, 1));
  }
  return null;
}

function draw(d: Draft, playerId: PlayerId): GameErrorCode | null {
  const { s } = d;
  const r = s.round;
  if (r.drawnCardId) return 'mustPlayDrawnCardOrPass';

  // Taking a stacked penalty ends your turn.
  if (r.pendingDraw > 0) {
    drawCards(d, playerId, r.pendingDraw, 'penalty');
    r.pendingDraw = 0;
    endTurnWithoutPlaying(d, playerId);
    return null;
  }

  const drawn: Card[] = [];
  for (;;) {
    const [card] = takeFromPile(d, 1);
    if (!card) break;
    drawn.push(card);
    if (canPlay(card, tableOf(r), s.rules)) {
      r.drawnCardId = card.id;
      break;
    }
    if (!s.rules.drawUntilPlayable) break;
  }
  giveCards(d, playerId, drawn, 'draw');

  // A playable card stays with the player, who may now play it or pass.
  if (!r.drawnCardId) endTurnWithoutPlaying(d, playerId);
  return null;
}

function pass(d: Draft, playerId: PlayerId): GameErrorCode | null {
  if (!d.s.round.drawnCardId) return 'nothingToPass';
  endTurnWithoutPlaying(d, playerId);
  return null;
}

function callOchno(d: Draft, playerId: PlayerId): GameErrorCode | null {
  const r = d.s.round;
  const hand = r.hands[playerId] ?? [];
  if (hand.length > 2 || hand.length === 0 || r.ochnoCalled.includes(playerId)) {
    return 'cannotCallOchno';
  }
  r.ochnoCalled.push(playerId);
  if (r.ochnoVulnerable === playerId) r.ochnoVulnerable = null;
  d.events.push({ type: 'ochnoCalled', playerId });
  return null;
}

function catchOchno(d: Draft, playerId: PlayerId, targetId: PlayerId): GameErrorCode | null {
  const r = d.s.round;
  if (playerId === targetId || r.ochnoVulnerable !== targetId) return 'cannotCatch';
  if ((r.hands[targetId] ?? []).length !== 1) return 'cannotCatch';
  r.ochnoVulnerable = null;
  d.events.push({ type: 'ochnoCaught', playerId, targetId });
  drawCards(d, targetId, 2, 'ochnoPenalty');
  return null;
}

/**
 * The player leaves and loses the match. Simple and fair for the rest of the table:
 * - their hand goes face down under the draw pile (back in play, unseen by anyone);
 * - if it was their turn, the turn moves on as if they had passed, and any stacked
 *   draw penalty aimed at them lapses (it isn't passed on to the next player);
 * - an open "Ochno!" catch on them closes;
 * - they are skipped from then on (turns, Skip/Reverse, dealing, the next deal).
 * When only one player is left, that player wins the match at once: `matchOver`, with a
 * `matchWon` event carrying the scores as they stand. Works between rounds too.
 */
function forfeit(d: Draft, playerId: PlayerId): GameErrorCode | null {
  const { s } = d;
  if (s.status === 'matchOver') return 'notPlaying';
  const seat = seatOf(s, playerId);
  if (seat < 0 || s.out.includes(playerId)) return 'unknownPlayer';

  const r = s.round;
  const theirTurn = s.status === 'playing' && r.turn === seat;
  s.out.push(playerId);
  r.drawPile.unshift(...(r.hands[playerId] ?? []));
  r.hands[playerId] = [];
  r.ochnoCalled = r.ochnoCalled.filter((id) => id !== playerId);
  if (r.ochnoVulnerable === playerId) r.ochnoVulnerable = null;
  d.events.push({ type: 'playerLeft', playerId });

  const remaining = s.players.filter((p) => !s.out.includes(p.id));
  if (remaining.length === 1) {
    const winner = remaining[0]!.id;
    r.pendingDraw = 0;
    r.drawnCardId = null;
    r.ochnoVulnerable = null;
    s.status = 'matchOver';
    s.matchWinner = winner;
    d.events.push({ type: 'matchWon', playerId: winner, scores: { ...s.scores } });
    return null;
  }
  if (theirTurn) {
    r.pendingDraw = 0;
    startTurn(d, step(s, seat, 1));
  }
  return null;
}

// ---------------------------------------------------------------------------
// Rounds and turns
// ---------------------------------------------------------------------------

/** Deals a round. `dealer` must still be in the match; players who left get no cards. */
function startRound(d: Draft, dealer: number, number: number) {
  const { s } = d;
  const n = activeCount(s);
  let drawPile: Card[];
  [drawPile, s.rng] = shuffle(createDeck(), s.rng);

  const hands: Record<PlayerId, Card[]> = {};
  for (const p of s.players) hands[p.id] = [];
  for (let i = 0; i < s.rules.handSize; i++) {
    for (let k = 1; k <= n; k++) {
      hands[idAt(s, step(s, dealer, k, 1))]!.push(drawPile.pop()!);
    }
  }

  // Flip the first card; a wild goes back under the pile.
  let first = drawPile.pop()!;
  while (isWild(first)) {
    drawPile.unshift(first);
    first = drawPile.pop()!;
  }

  s.status = 'playing';
  s.round = {
    ...emptyRound(),
    number,
    dealer,
    hands,
    drawPile,
    discardPile: [first],
    currentSuit: first.suit,
    turn: dealer,
  };
  d.events.push({
    type: 'roundStarted',
    round: number,
    dealerId: idAt(s, dealer),
    firstCard: first,
    handSize: s.rules.handSize,
  });

  // The first card's action applies to the first player.
  const firstSeat = step(s, dealer, 1, 1);
  switch (first.kind) {
    case 'skip':
      d.events.push({ type: 'turnSkipped', playerId: idAt(s, firstSeat) });
      startTurn(d, step(s, dealer, 2, 1));
      break;
    case 'reverse':
      if (n === 2) {
        d.events.push({ type: 'turnSkipped', playerId: idAt(s, firstSeat) });
        startTurn(d, dealer);
      } else {
        s.round.direction = -1;
        d.events.push({ type: 'directionChanged', direction: -1 });
        startTurn(d, step(s, dealer, 1, -1));
      }
      break;
    case 'drawTwo':
      drawCards(d, idAt(s, firstSeat), 2, 'penalty');
      d.events.push({ type: 'turnSkipped', playerId: idAt(s, firstSeat) });
      startTurn(d, step(s, dealer, 2, 1));
      break;
    default:
      startTurn(d, firstSeat);
  }
}

function endRound(d: Draft, winner: PlayerId) {
  const { s } = d;
  const r = s.round;
  let points = 0;
  for (const p of s.players) {
    if (p.id !== winner) points += handPoints(r.hands[p.id] ?? []);
  }
  s.scores[winner] = (s.scores[winner] ?? 0) + points;
  r.winner = winner;
  r.ochnoVulnerable = null;
  s.status = 'roundOver';
  d.events.push({ type: 'roundWon', playerId: winner, points, scores: { ...s.scores } });

  if (s.rules.singleRound || (s.scores[winner] ?? 0) >= s.rules.targetScore) {
    s.status = 'matchOver';
    s.matchWinner = winner;
    d.events.push({ type: 'matchWon', playerId: winner, scores: { ...s.scores } });
  }
}

function startTurn(d: Draft, seat: number) {
  d.s.round.turn = seat;
  d.s.round.drawnCardId = null;
  d.events.push({ type: 'turnStarted', playerId: idAt(d.s, seat) });
}

function skipNext(d: Draft) {
  const { s } = d;
  d.events.push({ type: 'turnSkipped', playerId: idAt(s, step(s, s.round.turn, 1)) });
  startTurn(d, step(s, s.round.turn, 2));
}

function endTurnWithoutPlaying(d: Draft, playerId: PlayerId) {
  d.events.push({ type: 'turnPassed', playerId });
  startTurn(d, step(d.s, d.s.round.turn, 1));
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** Moves up to `count` cards from the draw pile to a player, reshuffling if needed. */
function drawCards(d: Draft, playerId: PlayerId, count: number, reason: DrawReason): Card[] {
  const cards = takeFromPile(d, count);
  giveCards(d, playerId, cards, reason);
  return cards;
}

function takeFromPile(d: Draft, count: number): Card[] {
  const r = d.s.round;
  const out: Card[] = [];
  while (out.length < count) {
    if (r.drawPile.length === 0 && !reshuffle(d)) break;
    out.push(r.drawPile.pop()!);
  }
  return out;
}

function giveCards(d: Draft, playerId: PlayerId, cards: Card[], reason: DrawReason) {
  if (cards.length === 0) return;
  const r = d.s.round;
  r.hands[playerId]!.push(...cards);
  r.ochnoCalled = r.ochnoCalled.filter((id) => id !== playerId);
  if (r.ochnoVulnerable === playerId) r.ochnoVulnerable = null;
  d.events.push({ type: 'cardsDrawn', playerId, count: cards.length, cards, reason });
}

/** Shuffles the discard pile (minus its top card) back into the draw pile. */
function reshuffle(d: Draft): boolean {
  const r = d.s.round;
  if (r.discardPile.length <= 1) return false;
  const top = r.discardPile.pop()!;
  [r.drawPile, d.s.rng] = shuffle(r.discardPile, d.s.rng);
  r.discardPile = [top];
  d.events.push({ type: 'deckReshuffled', drawPileCount: r.drawPile.length });
  return true;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function seatOf(s: GameState, id: PlayerId): number {
  return s.players.findIndex((p) => p.id === id);
}

function idAt(s: GameState, seat: number): PlayerId {
  const player = s.players[seat];
  if (!player) throw new Error(`No player at seat ${seat}`);
  return player.id;
}

/**
 * Seat `steps` turns away from `from`, following `direction` (the round's, by default) and
 * skipping players who left. `from` itself may be a player who left.
 */
function step(
  s: GameState,
  from: number,
  steps: number,
  direction: number = s.round.direction,
): number {
  const n = s.players.length;
  if (s.out.length === 0) return (((from + steps * direction) % n) + n) % n;
  let seat = from;
  for (let taken = 0; taken < steps;) {
    seat = (((seat + direction) % n) + n) % n;
    if (!s.out.includes(idAt(s, seat))) taken++;
  }
  return seat;
}

/** Players still in the match. */
function activeCount(s: GameState): number {
  return s.players.length - s.out.length;
}

function emptyRound(): RoundState {
  return {
    number: 0,
    dealer: 0,
    hands: {},
    drawPile: [],
    discardPile: [],
    currentSuit: 'ember',
    direction: 1,
    turn: 0,
    pendingDraw: 0,
    drawnCardId: null,
    ochnoCalled: [],
    ochnoVulnerable: null,
    winner: null,
  };
}

function cloneState(s: GameState): GameState {
  const r = s.round;
  const hands: Record<PlayerId, Card[]> = {};
  for (const id of Object.keys(r.hands)) hands[id] = r.hands[id]!.slice();
  return {
    ...s,
    rules: { ...s.rules },
    players: s.players.map((p) => ({ ...p })),
    scores: { ...s.scores },
    out: s.out.slice(),
    round: {
      ...r,
      hands,
      drawPile: r.drawPile.slice(),
      discardPile: r.discardPile.slice(),
      ochnoCalled: r.ochnoCalled.slice(),
    },
  };
}
