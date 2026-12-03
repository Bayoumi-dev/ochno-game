import type { RngState } from './rng';
import type { Card, Suit } from './types';

export type PlayerId = string;
export type Direction = 1 | -1;

/** House rules, chosen per room. */
export type Rules = {
  /** Cards dealt to each player. */
  handSize: number;
  /** First player to reach this score wins the match (when `singleRound` is off). */
  targetScore: number;
  /** One round is the whole match: whoever empties their hand first wins. No points race. */
  singleRound: boolean;
  /** +2 can be answered with +2 or +4, and +4 with +4; the total passes on. */
  stackDraws: boolean;
  /** When you have nothing to play, keep drawing until you can play. */
  drawUntilPlayable: boolean;
};

export const DEFAULT_RULES: Rules = {
  handSize: 7,
  targetScore: 500,
  singleRound: false,
  stackDraws: false,
  drawUntilPlayable: false,
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export type Player = { id: PlayerId; name: string };

export type RoundState = {
  number: number;
  /** Seat index of the dealer; the player after them starts. */
  dealer: number;
  hands: Record<PlayerId, Card[]>;
  /** Face down; the last element is the top of the pile. */
  drawPile: Card[];
  /** Face up; the last element is the card to match. */
  discardPile: Card[];
  /** Suit to match. Equals the top card's suit, or the suit chosen for a wild. */
  currentSuit: Suit;
  direction: Direction;
  /** Seat index of the player whose turn it is. */
  turn: number;
  /** Cards the current player must draw (only builds up when stacking is on). */
  pendingDraw: number;
  /** Set after a draw gave the current player a playable card: they may play it or pass. */
  drawnCardId: string | null;
  /** Players who called "Ochno!" and haven't drawn since. */
  ochnoCalled: PlayerId[];
  /** A player down to one card who didn't call; others can catch them until the next turn. */
  ochnoVulnerable: PlayerId | null;
  winner: PlayerId | null;
};

export type GameStatus = 'playing' | 'roundOver' | 'matchOver';

export type GameState = {
  /** Increments on every accepted action; clients send it back to reject stale moves. */
  version: number;
  rules: Rules;
  /** Seat order. */
  players: Player[];
  scores: Record<PlayerId, number>;
  status: GameStatus;
  round: RoundState;
  rng: RngState;
  matchWinner: PlayerId | null;
  /**
   * Players who left the match (forfeited), in the order they left. They stay in `players`
   * (seat order doesn't change) but are skipped: no cards, no turns, never dealt in again.
   */
  out: PlayerId[];
};

export type Action =
  | { type: 'play'; playerId: PlayerId; cardId: string; chosenSuit?: Suit }
  | { type: 'draw'; playerId: PlayerId }
  | { type: 'pass'; playerId: PlayerId }
  | { type: 'callOchno'; playerId: PlayerId }
  | { type: 'catchOchno'; playerId: PlayerId; targetId: PlayerId }
  | { type: 'nextRound' }
  /**
   * The player leaves the match and loses it. Their hand goes face down under the draw pile
   * and they are skipped from then on; if one player is left, that player wins the match.
   * The server sends it for a player who leaves; it is never a client message.
   */
  | { type: 'forfeit'; playerId: PlayerId };

export type DrawReason = 'draw' | 'penalty' | 'ochnoPenalty';

export type GameEvent =
  | { type: 'roundStarted'; round: number; dealerId: PlayerId; firstCard: Card; handSize: number }
  | { type: 'turnStarted'; playerId: PlayerId }
  | { type: 'cardPlayed'; playerId: PlayerId; card: Card; chosenSuit?: Suit }
  /** `cards` is emptied for everyone except the drawer by `eventsFor`. */
  | { type: 'cardsDrawn'; playerId: PlayerId; count: number; cards: Card[]; reason: DrawReason }
  | { type: 'turnSkipped'; playerId: PlayerId }
  | { type: 'turnPassed'; playerId: PlayerId }
  | { type: 'directionChanged'; direction: Direction }
  | { type: 'deckReshuffled'; drawPileCount: number }
  | { type: 'ochnoCalled'; playerId: PlayerId }
  | { type: 'ochnoCaught'; playerId: PlayerId; targetId: PlayerId }
  | { type: 'roundWon'; playerId: PlayerId; points: number; scores: Record<PlayerId, number> }
  | { type: 'matchWon'; playerId: PlayerId; scores: Record<PlayerId, number> }
  /** The player left the match (forfeit). A `matchWon` follows when one player is left. */
  | { type: 'playerLeft'; playerId: PlayerId };

export type GameErrorCode =
  | 'notPlaying'
  | 'unknownPlayer'
  | 'notYourTurn'
  | 'cardNotInHand'
  | 'illegalCard'
  | 'suitRequired'
  | 'suitNotAllowed'
  | 'mustPlayDrawnCardOrPass'
  | 'nothingToPass'
  | 'cannotCallOchno'
  | 'cannotCatch'
  | 'roundNotOver';

export type ActionResult =
  { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: GameErrorCode };
