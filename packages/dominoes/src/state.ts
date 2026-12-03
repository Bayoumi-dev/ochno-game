import type { RngState } from '@ochno/engine';

import type { Tile } from './tiles';

export type PlayerId = string;

/**
 * `draw`: no match means drawing until you can play. `block`: no drawing, you pass.
 * `fives`: like draw, and you score when the open ends add up to a multiple of five.
 */
export const DOMINO_MODES = ['draw', 'block', 'fives'] as const;
export type DominoMode = (typeof DOMINO_MODES)[number];

/** Points that win the match; 0 is a single round. */
export const DOMINO_TARGETS = [0, 50, 100] as const;
export type DominoTarget = (typeof DOMINO_TARGETS)[number];

export type DominoRules = { mode: DominoMode; target: DominoTarget };
export const DEFAULT_DOMINO_RULES: DominoRules = { mode: 'draw', target: 0 };

export const MIN_DOMINO_PLAYERS = 2;
export const MAX_DOMINO_PLAYERS = 4;
export const HAND_SIZE = 7;

export type End = 'left' | 'right';

/** A tile on the table, with the number facing each way along the chain. */
export type Placed = { tile: Tile; left: number; right: number };

export type DominoPlayer = { id: PlayerId; name: string };

/** `roundOver`: the hands are shown, and `nextRound` deals again. */
export type DominoStatus = 'playing' | 'roundOver' | 'over';

/** `out`: played their last tile. `blocked`: nobody could move and they held the least. */
export type RoundReason = 'out' | 'blocked';

export type RoundResult = {
  winner: PlayerId;
  reason: RoundReason;
  /** What the winner scored for it. */
  points: number;
  /** Everyone's tiles at the end, face up. */
  hands: Record<PlayerId, Tile[]>;
};

/** The whole match, hands and pile included: players get `viewFor` instead. */
export type DominoState = {
  /** Increments on every accepted action; clients send it back to reject stale moves. */
  version: number;
  rules: DominoRules;
  /** Seat order, which is also turn order. */
  players: DominoPlayer[];
  hands: Record<PlayerId, Tile[]>;
  /** The face-down pile; the last one is drawn next. */
  pile: Tile[];
  /** The tiles on the table from left to right. */
  chain: Placed[];
  /** Where in `chain` the round's first tile is. */
  first: number;
  /** Seat index of the player whose turn it is. */
  turn: number;
  /** Passes in a row. */
  passes: number;
  status: DominoStatus;
  round: number;
  scores: Record<PlayerId, number>;
  /** Numbers each player has shown they don't hold, this round. Everyone saw it. */
  lacks: Record<PlayerId, number[]>;
  /** Players who left the match, in the order they left. */
  out: PlayerId[];
  winner: PlayerId | null;
  lastRound: RoundResult | null;
  rng: RngState;
};

export type DominoAction =
  | { type: 'play'; playerId: PlayerId; tile: Tile; end: End }
  | { type: 'draw'; playerId: PlayerId }
  | { type: 'pass'; playerId: PlayerId }
  /** Deals the next round; anyone at the table may ask. */
  | { type: 'nextRound' }
  /** Sent by the server for a player who leaves; never a client message. */
  | { type: 'forfeit'; playerId: PlayerId };

export type DominoEvent =
  | { type: 'roundStarted'; round: number }
  | { type: 'turnStarted'; playerId: PlayerId }
  /** `opening`: the round's first tile, put down by the rules. `points`: scored at fives. */
  | {
      type: 'played';
      playerId: PlayerId;
      tile: Tile;
      end: End;
      opening: boolean;
      points: number;
    }
  /** `tile` is null in other players' copy. */
  | { type: 'drew'; playerId: PlayerId; tile: Tile | null }
  | { type: 'passed'; playerId: PlayerId }
  | { type: 'roundWon'; playerId: PlayerId; reason: RoundReason; points: number }
  | { type: 'matchWon'; playerId: PlayerId }
  | { type: 'playerLeft'; playerId: PlayerId };

export type DominoErrorCode =
  | 'notPlaying'
  | 'unknownPlayer'
  | 'notYourTurn'
  | 'tileNotInHand'
  | 'illegalTile'
  | 'mustPlay'
  | 'mustDraw'
  | 'nothingToDraw'
  | 'roundNotOver';

export type DominoActionResult =
  { ok: true; state: DominoState; events: DominoEvent[] } | { ok: false; error: DominoErrorCode };

/** What one player may see: their own tiles, and how many the others hold. */
export type DominoView = {
  version: number;
  rules: DominoRules;
  you: PlayerId;
  players: { id: PlayerId; name: string; count: number }[];
  hand: Tile[];
  pile: number;
  chain: Placed[];
  first: number;
  turn: number;
  status: DominoStatus;
  round: number;
  scores: Record<PlayerId, number>;
  out: PlayerId[];
  winner: PlayerId | null;
  lastRound: RoundResult | null;
};
