import type { RngState } from '@ochno/engine';

import type { Colour } from './board';

export type PlayerId = string;
export type TokenIndex = 0 | 1 | 2 | 3;

/** House rules, chosen per room. */
export type LudoRules = {
  /**
   * The first player to get all four tokens home wins and the match ends.
   * When false, play continues until only one player is left, and `ranking`
   * holds the full finishing order.
   */
  firstWinsOnly: boolean;
  /**
   * Tokens a player must get home to finish: 4 (the classic game) or 2 (a quick game).
   * Everyone still has four tokens on the board.
   */
  goal: LudoGoal;
};

/** The goals a table can play to: tokens home needed to win. */
export const LUDO_GOALS = [2, 4] as const;
export type LudoGoal = (typeof LUDO_GOALS)[number];

export const DEFAULT_LUDO_RULES: LudoRules = {
  firstWinsOnly: true,
  goal: 4,
};

export const MIN_LUDO_PLAYERS = 2;
export const MAX_LUDO_PLAYERS = 4;

export type LudoPlayer = { id: PlayerId; name: string; colour: Colour };

/** `roll`: the current player must roll. `move`: they rolled `dice` and must pick a token. */
export type LudoPhase = 'roll' | 'move';
export type LudoStatus = 'playing' | 'over';

/** The whole match. Nothing is hidden, so every player may see all of it. */
export type LudoState = {
  /** Increments on every accepted action; clients send it back to reject stale moves. */
  version: number;
  rules: LudoRules;
  /** Seat order, which is also turn order (clockwise round the board). */
  players: LudoPlayer[];
  /** Progress of each player's four tokens (see board.ts: -1 yard, 0..55 path, 56 home). */
  tokens: Record<PlayerId, number[]>;
  /** Seat index of the player whose turn it is. */
  turn: number;
  phase: LudoPhase;
  /** The die value to move with during the `move` phase; null while waiting for a roll. */
  dice: number | null;
  /** Sixes rolled in a row by the current player this turn. */
  sixesInRow: number;
  status: LudoStatus;
  winner: PlayerId | null;
  /**
   * Players in the order they got all their tokens home. When the match ends because
   * everyone else left, the last player standing is added here too (and wins).
   * Players who left before getting home are never in it: see `out` and `placementOf`.
   */
  ranking: PlayerId[];
  /**
   * Players who left the match (forfeited), in the order they left. They stay in `players`
   * (seat order and colours don't change), their tokens are back in the yard (the app
   * hides them), and they are skipped from then on. They place last: see `placementOf`.
   */
  out: PlayerId[];
  rng: RngState;
};

export type LudoAction =
  | { type: 'roll'; playerId: PlayerId }
  | { type: 'move'; playerId: PlayerId; token: TokenIndex }
  /**
   * The player leaves and loses the match; allowed whether or not it's their turn. The
   * server sends it for a player who leaves; it is never a client message.
   */
  | { type: 'forfeit'; playerId: PlayerId };

export type TurnPassReason = 'noMoves' | 'threeSixes';
export type ExtraRollReason = 'six' | 'capture' | 'home';

export type LudoEvent =
  | { type: 'turnStarted'; playerId: PlayerId }
  | { type: 'rolled'; playerId: PlayerId; value: number }
  | { type: 'moved'; playerId: PlayerId; token: TokenIndex; from: number; to: number }
  /** `token` is the captured token's index among `targetId`'s tokens. */
  | { type: 'captured'; playerId: PlayerId; targetId: PlayerId; token: TokenIndex }
  | { type: 'tokenHome'; playerId: PlayerId; token: TokenIndex }
  | { type: 'turnPassed'; playerId: PlayerId; reason: TurnPassReason }
  | { type: 'extraRoll'; playerId: PlayerId; reason: ExtraRollReason }
  /** `place` is 1 for the first player home. */
  | { type: 'playerFinished'; playerId: PlayerId; place: number }
  | { type: 'matchWon'; playerId: PlayerId; ranking: PlayerId[] }
  /** The player left the match (forfeit). A `matchWon` follows when one player is left. */
  | { type: 'playerLeft'; playerId: PlayerId };

export type LudoErrorCode =
  'notPlaying' | 'unknownPlayer' | 'notYourTurn' | 'mustRoll' | 'mustMove' | 'illegalMove';

export type LudoActionResult =
  { ok: true; state: LudoState; events: LudoEvent[] } | { ok: false; error: LudoErrorCode };
